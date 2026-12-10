import json
import re
import time

from . import storage

# Tarayıcıyla paylaşılacak açık beyaz liste; dil önekleri ayrıca uygulanır.
EXACT_KEYS = frozenset(("savedWords", "savedTomb", "dictHistory", "dictLog", "studyLog", "zaman:boxes", "zaman:daily", "pekistir:known", "pekistir:stats", "gramer:progress", "ielts:profile", "ielts:roadmap", "ielts:results", "ielts:grammar", "ielts:levels", "ielts:writing:draft", "sinav:profile", "sinav:roadmap", "sinav:results", "sinav:grammar", "sinav:writing:draft"))
PATTERN_KEYS = re.compile(r"^(?:dictation:[A-Za-z0-9_:-]{1,40}:progress|notes:[A-Za-z0-9_:-]{1,40})$")
MERGEABLE = {"savedWords", "savedTomb", "studyLog", "dictLog", "dictHistory"}
VALUE_LIMIT = 512 * 1024
TOTAL_LIMIT = 5 * 1024 * 1024


class SyncError(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status


def base_name(name):
    return name[3:] if name.startswith(("es:", "de:")) else name


def allowed(name):
    return isinstance(name, str) and len(name) <= 80 and (base_name(name) in EXACT_KEYS or bool(PATTERN_KEYS.fullmatch(base_name(name))))


def document(sub, name):
    return f"users/{sub}/k/{name.encode('utf-8').hex()}.json"


def number(value):
    return value if isinstance(value, (int, float)) and not isinstance(value, bool) and abs(value) != float('inf') and value == value else 0


def merge_value(name, server, client, context=None):
    context = context or {}
    if name == "savedWords":
        result = [dict(x) for x in server if isinstance(x, dict) and isinstance(x.get('key'), str)] if isinstance(server, list) else []
        indexes = {x['key']: i for i, x in enumerate(result)}
        for x in client if isinstance(client, list) else []:
            if not isinstance(x, dict) or not isinstance(x.get('key'), str):
                continue
            i = indexes.get(x['key'])
            if i is None:
                indexes[x['key']] = len(result)
                result.append(dict(x))
            elif number(x.get('updatedAt')) > number(result[i].get('updatedAt')):
                result[i] = dict(x)
        tomb = context.get('savedTomb') or {}
        return [x for x in result if x['key'] not in tomb or number(tomb[x['key']]) < number(x.get('updatedAt'))]
    if name in ('savedTomb', 'studyLog'):
        result = dict(server) if isinstance(server, dict) else {}
        for key, value in (client.items() if isinstance(client, dict) else []):
            result[key] = max(number(result.get(key)), number(value))
        if name == 'savedTomb':
            cutoff = context.get('now', time.time() * 1000) - 90 * 86400000
            result = {k: v for k, v in result.items() if number(v) >= cutoff}
        return result
    if name == 'dictLog':
        result = dict(server) if isinstance(server, dict) else {}
        for key, entry in (client.items() if isinstance(client, dict) else []):
            if not isinstance(entry, dict):
                continue
            old = result.get(key)
            if not isinstance(old, dict):
                result[key] = entry.copy()
                continue
            a, b = number(old.get('last')), number(entry.get('last'))
            tr = (entry.get('tr') if b > a else old.get('tr')) or old.get('tr') or entry.get('tr') or ''
            result[key] = {'n': max(number(old.get('n')), number(entry.get('n'))), 'first': min(number(old.get('first')), number(entry.get('first'))), 'last': max(a, b), 'tr': tr}
        return dict(sorted(result.items(), key=lambda pair: number(pair[1].get('last')) if isinstance(pair[1], dict) else 0, reverse=True)[:2000])
    if name == 'dictHistory':
        items = []
        for item in (client if isinstance(client, list) else []) + (server if isinstance(server, list) else []):
            if isinstance(item, str) and item not in items:
                items.append(item)
        log = context.get('dictLog') or {}
        items.sort(key=lambda item: -number(log.get(item, {}).get('last')) if isinstance(log.get(item), dict) else 0)
        return items[:12]
    return client


def apply(sub, client_rev, changes):
    manifest_name = f"users/{sub}/manifest.json"
    manifest = storage.read(manifest_name, {'rev': 0, 'keys': {}})
    manifest = {'rev': manifest.get('rev', 0), 'keys': dict(manifest.get('keys', {}))}
    meta = manifest['keys']
    rejected = [name for name in changes if not allowed(name)]
    valid = {name: value for name, value in changes.items() if allowed(name) and isinstance(value, dict) and isinstance(value.get('t'), (int, float)) and not isinstance(value.get('t'), bool) and number(value['t']) == value['t'] and (value.get('deleted') is True or 'value' in value)}
    for change in valid.values():
        if change.get('deleted') is not True:
            size = len(json.dumps(change['value'], ensure_ascii=False, separators=(',', ':'), allow_nan=False).encode('utf-8'))
            if size > VALUE_LIMIT:
                raise SyncError(413, 'Bir değer 512 KB sınırını aşıyor.')
    pending = {}
    def get(name):
        if name in pending:
            return pending[name]
        if name not in meta or meta[name].get('deleted'):
            return None
        return storage.read(document(sub, name))
    # Aynı anda iki cihaz yazarsa okuma-yazma yarışı olabilir; REST pipeline WATCH sunmaz.
    # Bir sonraki senkronda veriler yeniden birleşir.
    order = {'savedTomb': 0, 'dictLog': 1, 'savedWords': 2, 'dictHistory': 3}
    for name in sorted(valid, key=lambda n: order.get(base_name(n), 2)):
        change = valid[name]
        base = base_name(name)
        old = get(name)
        old_t = meta.get(name, {}).get('t', 0)
        deleted = change.get('deleted') is True
        if deleted and base in MERGEABLE:
            continue
        if base in MERGEABLE:
            prefix = name[:-len(base)]
            tomb = get(prefix + 'savedTomb')
            log = get(prefix + 'dictLog')
            context = {'savedTomb': tomb.get('value', {}) if tomb else {}, 'dictLog': log.get('value', {}) if log else {}}
            value = merge_value(base, old.get('value') if old else None, change.get('value'), context)
            t = max(old_t, change['t'])
            new = {'value': value, 't': t}
        elif change['t'] > old_t or name not in meta:
            new = {'deleted': True, 't': change['t']} if deleted else {'value': change['value'], 't': change['t']}
        else:
            continue
        if old is None and meta.get(name, {}).get('deleted'):
            previous = {'deleted': True, 't': old_t}
        else:
            previous = {k: old[k] for k in ('value', 't')} if old else None
        if new != previous:
            pending[name] = new
    # Tomb değişikliği, bu istekte gönderilmemiş kayıtları da temizler.
    for name in list(pending):
        if base_name(name) != 'savedTomb':
            continue
        words_name = name[:-len('savedTomb')] + 'savedWords'
        words = get(words_name)
        if words:
            filtered = merge_value('savedWords', words['value'], [], {'savedTomb': pending[name]['value']})
            if filtered != words['value']:
                pending[words_name] = {'value': filtered, 't': max(words['t'], pending[name]['t'])}
    sizes = {}
    for name, item in pending.items():
        if not item.get('deleted'):
            size = len(json.dumps(item['value'], ensure_ascii=False, separators=(',', ':'), allow_nan=False).encode('utf-8'))
            if size > VALUE_LIMIT:
                raise SyncError(413, 'Bir değer 512 KB sınırını aşıyor.')
            sizes[name] = size
    total = sum(info.get('size', 0) for name, info in meta.items() if name not in pending) + sum(sizes.values())
    if total > TOTAL_LIMIT:
        raise SyncError(413, 'Hesabın 5 MB eşitleme sınırı aşıldı.')
    for name, item in pending.items():
        manifest['rev'] += 1
        rev = manifest['rev']
        meta[name] = {'t': item['t'], 'rev': rev, **({'deleted': True} if item.get('deleted') else {'size': sizes[name]})}
        ok = storage.delete(document(sub, name)) if item.get('deleted') else storage.write(document(sub, name), {'name': name, **item, 'rev': rev})
        if not ok:
            raise SyncError(503, 'Eşitleme verisi kaydedilemedi.')
    if pending and not storage.write(manifest_name, manifest):
        raise SyncError(503, 'Eşitleme dizini kaydedilemedi.')
    result = {}
    for name, info in meta.items():
        item = {'deleted': True, 't': info['t']} if info.get('deleted') else get(name)
        if not item:
            continue
        item = {k: item[k] for k in ('deleted', 't') if k in item} if item.get('deleted') else {'value': item['value'], 't': item['t']}
        sent = valid.get(name)
        if (sent is not None and item != ({'deleted': True, 't': sent['t']} if sent.get('deleted') is True else {'value': sent['value'], 't': sent['t']})) or (name not in valid and info['rev'] > client_rev):
            result[name] = item
    return {'rev': manifest['rev'], 'keys': result, 'rejected': rejected}
