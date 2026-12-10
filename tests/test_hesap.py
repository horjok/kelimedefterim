from tests.support import ApiTest

import os
from unittest import mock
from backend import accounts, app as app_module, storage, sync


class AccountTests(ApiTest):
    def setUp(self):
        super().setUp()
        self.patches = [mock.patch.object(accounts, 'GOOGLE_CLIENT_ID', 'test-client'),
                        mock.patch.object(accounts, 'SESSION_SECRET', 's' * 32),
                        mock.patch.dict(app_module.app.config, {'SECRET_KEY': 's' * 32})]
        for patch in self.patches:
            patch.start()

    def tearDown(self):
        for patch in reversed(self.patches):
            patch.stop()
        super().tearDown()

    def test_google_oturum_cikis(self):
        info = {'sub': 'user_google_test', 'iss': 'accounts.google.com', 'name': 'Ada', 'email': 'a@test', 'picture': ''}
        with mock.patch('google.oauth2.id_token.verify_oauth2_token', return_value=info):
            response = self.client.post('/api/auth/google', json={'credential': 'fake'})
        self.assertEqual(response.status_code, 200)
        self.assertIn('HttpOnly', response.headers['Set-Cookie'])
        self.assertIn('SameSite=Lax', response.headers['Set-Cookie'])
        self.assertEqual(self.client.get('/api/account').json['user']['name'], 'Ada')
        self.client.post('/api/auth/logout', json={})
        self.assertIsNone(self.client.get('/api/account').json['user'])

    def test_google_hatalari_ve_kapali(self):
        with mock.patch('google.oauth2.id_token.verify_oauth2_token', side_effect=ValueError):
            self.assertEqual(self.client.post('/api/auth/google', json={}).status_code, 401)
        with mock.patch('google.oauth2.id_token.verify_oauth2_token', return_value={'iss': 'invalid'}):
            self.assertEqual(self.client.post('/api/auth/google', json={}).status_code, 401)
        with mock.patch.object(accounts, 'GOOGLE_CLIENT_ID', ''):
            self.assertFalse(self.client.get('/api/account').json['enabled'])
            self.assertEqual(self.client.post('/api/auth/google', json={}).status_code, 404)
        self.assertEqual(self.client.post('/api/auth/google', data='a').status_code, 415)

    def test_test_girisi_ve_hesap_silme(self):
        with mock.patch.dict(os.environ, {'ACCOUNT_TEST_LOGIN': '1'}):
            self.assertEqual(self.client.post('/api/auth/test', json={'sub': 'del_user', 'name': 'Test'}).status_code, 200)
            self.client.post('/api/sync', json={'rev': 0, 'changes': {'notes:abc': {'value': 'x', 't': 1}}})
            old_cookie = self.client.get_cookie('session').value
            self.assertEqual(self.client.delete('/api/account', json={}).status_code, 200)
            self.assertIsNone(storage.read(sync.document('del_user', 'notes:abc')))
            self.client.set_cookie('session', old_cookie)
            self.assertIsNone(self.client.get('/api/account').json['user'])
            with mock.patch.object(accounts, 'ON_VERCEL', True):
                self.assertEqual(self.client.post('/api/auth/test', json={}).status_code, 404)
        self.assertEqual(self.client.post('/api/sync', json={'changes': {}}).status_code, 401)
