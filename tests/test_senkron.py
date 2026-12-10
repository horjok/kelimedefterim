from tests.support import ApiTest

import time
from unittest import mock
from backend import ratelimit, storage, sync


class SyncTests(ApiTest):
    def test_birlesim_ve_rev(self):
        sub = 'sync_a'
        now = int(time.time() * 1000)
        first = sync.apply(sub, 0, {'savedWords': {'value': [{'key': 'w:a', 'updatedAt': now}], 't': now}, 'studyLog': {'value': {'2026-01-01': 3}, 't': 1}, 'bad': {'value': 1, 't': 1}})
        self.assertEqual(first['rejected'], ['bad'])
        second = sync.apply(sub, 0, {'savedWords': {'value': [{'key': 'w:b', 'updatedAt': now}], 't': now}, 'studyLog': {'value': {'2026-01-01': 5}, 't': 2}})
        self.assertEqual(len(second['keys']['savedWords']['value']), 2)
        self.assertNotIn('studyLog', second['keys'])  # birleşik değer gönderilenle aynı
        self.assertEqual(sync.apply(sub, 0, {})['keys']['studyLog']['value']['2026-01-01'], 5)
        changes = {'savedTomb': {'value': {'w:a': now + 1}, 't': now + 1}, 'savedWords': {'value': [{'key': 'w:a', 'updatedAt': now}], 't': now + 1}}
        result = sync.apply(sub, second['rev'], changes)
        self.assertEqual([x['key'] for x in result['keys']['savedWords']['value']], ['w:b'])
        self.assertEqual(sync.apply(sub, result['rev'], {})['keys'], {})
        self.assertIn('savedWords', sync.apply(sub, 0, {})['keys'])

    def test_digerleri_ve_silme(self):
        sub = 'sync_b'
        sync.apply(sub, 0, {'dictLog': {'value': {'a': {'n': 1, 'first': 10, 'last': 20, 'tr': 'bir'}}, 't': 1}, 'notes:x': {'value': 'eski', 't': 10}})
        r = sync.apply(sub, 0, {'dictLog': {'value': {'a': {'n': 3, 'first': 15, 'last': 30, 'tr': 'iki'}, 'b': {'n': 1, 'first': 1, 'last': 40, 'tr': ''}}, 't': 2}, 'dictHistory': {'value': ['a', 'b'], 't': 2}, 'notes:x': {'value': 'yeni', 't': 9}})
        self.assertEqual(r['keys']['notes:x']['value'], 'eski')
        self.assertEqual(r['keys']['dictHistory']['value'], ['b', 'a'])
        self.assertEqual(r['keys']['dictLog']['value']['a'], {'n': 3, 'first': 10, 'last': 30, 'tr': 'iki'})
        sync.apply(sub, r['rev'], {'notes:x': {'deleted': True, 't': 11}})
        self.assertTrue(sync.apply(sub, 0, {})['keys']['notes:x']['deleted'])
        self.assertIsNone(storage.read(sync.document(sub, 'notes:x')))

    def test_boyut_atomiklik_ve_depo(self):
        sub = 'sync_limit'
        with self.assertRaises(sync.SyncError) as err:
            sync.apply(sub, 0, {'notes:a': {'value': 'x' * (512 * 1024), 't': 1}})
        self.assertEqual(err.exception.status, 413)
        self.assertIsNone(storage.read(f'users/{sub}/manifest.json'))
        changes = {f'notes:{i}': {'value': 'x' * (512 * 1024 - 2), 't': 1} for i in range(11)}
        with self.assertRaises(sync.SyncError):
            sync.apply(sub, 0, changes)
        self.assertIsNone(storage.read(f'users/{sub}/manifest.json'))
        sent = []
        with mock.patch.object(storage, 'USE_REDIS', True), mock.patch.object(storage, 'redis', side_effect=lambda *cmd: sent.extend(cmd)):
            storage.write(sync.document(sub, 'notes:x'), {})
            storage.delete(sync.document(sub, 'notes:x'))
        self.assertEqual(sent[0][1], 'kd:users/sync_limit/k/6e6f7465733a78.json')
        self.assertEqual(sent[2][0], 'DEL')
        self.assertEqual(sent[3][0], 'SREM')
        self.assertFalse(storage.delete('../bad.json'))

    def test_gruplar(self):
        self.assertEqual(ratelimit.group_of('POST', '/api/auth/google', {}, None), 'auth')
        self.assertEqual(ratelimit.group_of('POST', '/api/sync', {}, None), 'sync')
