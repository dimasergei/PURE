#!/usr/bin/env python3
"""Offline checks: exact build selection, read-only requests, scoped JWT and output."""
import base64
import contextlib
import importlib.util
import io
import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch
from urllib.error import HTTPError

spec = importlib.util.spec_from_file_location('status', Path(__file__).with_name('studio-testflight-status.py'))
status = importlib.util.module_from_spec(spec)
spec.loader.exec_module(status)
BUILD_ID = '11111111-1111-4111-8111-111111111111'


class Fixture:
    def __init__(self):
        self.calls = []
        self.processing, self.internal, self.expired = 'VALID', 'IN_BETA_TESTING', False
        self.group_count, self.found, self.version = 1, True, '1.0.5'
        self.group_id = status.EXPECTED_INTERNAL_GROUP_ID
        self.member, self.next_page = True, False

    def get(self, path, query):
        self.calls.append((path, query))
        if path == f'/v1/apps/{status.APP_ID}':
            return {'data': {'id': status.APP_ID, 'attributes': {'bundleId': status.BUNDLE_ID}}}
        if path == status.GROUP_BUILDS_PATH:
            assert query == {'limit': '200'}
            return {'data': [{'type': 'builds', 'id': BUILD_ID if self.member else 'other-build'}],
                    'links': {'next': 'not-followed' if self.next_page else None}}
        self.assert_app(query)
        if path == '/v1/builds':
            return {'data': ([{'type': 'builds', 'id': BUILD_ID,
                'attributes': {'version': '6', 'processingState': self.processing,
                               'expired': self.expired, 'buildAudienceType': 'INTERNAL_ONLY'},
                'relationships': {'preReleaseVersion': {'data': {'type': 'preReleaseVersions', 'id': 'release'}},
                                  'buildBetaDetail': {'data': {'type': 'buildBetaDetails', 'id': 'detail'}}}}] if self.found else []),
                'included': [{'type': 'preReleaseVersions', 'id': 'release',
                              'attributes': {'version': self.version, 'platform': 'IOS'}},
                             {'type': 'buildBetaDetails', 'id': 'detail',
                              'attributes': {'internalBuildState': self.internal}}]}
        assert path == '/v1/betaGroups' and 'filter[builds]' not in query
        return {'data': [{'type': 'betaGroups', 'id': self.group_id if i == 0 else str(i),
                          'attributes': {'isInternalGroup': True, 'email': 'must-not-be-printed@example.test'}}
                         for i in range(self.group_count)]}

    @staticmethod
    def assert_app(query):
        assert query['filter[app]'] == status.APP_ID


class StatusTests(unittest.TestCase):
    def test_exact_build_requires_processed_testing_and_group_association(self):
        fixture = Fixture()
        result = status.read_status(fixture, '1.0.5', '6')
        self.assertTrue(result['available_for_internal_testing'])
        self.assertEqual(result['build_id'], BUILD_ID)
        self.assertEqual(result['internal_group_count'], 1)
        self.assertTrue(result['expected_internal_group_assigned'])
        query = fixture.calls[1][1]
        self.assertEqual(query['filter[version]'], '6')
        self.assertEqual(query['filter[preReleaseVersion.version]'], '1.0.5')
        self.assertEqual(query['filter[preReleaseVersion.platform]'], 'IOS')
        self.assertNotIn('email', json.dumps(result))
        self.assertNotIn('betaTesters', json.dumps(fixture.calls))

    def test_a_different_internal_group_cannot_confirm_owner_availability(self):
        fixture = Fixture()
        fixture.group_id = '22222222-2222-4222-8222-222222222222'
        result = status.read_status(fixture, '1.0.5', '6')
        self.assertEqual(result['internal_group_count'], 0)
        self.assertEqual(result['internal_state'], 'IN_BETA_TESTING')
        self.assertFalse(result['expected_internal_group_assigned'])
        self.assertFalse(result['available_for_internal_testing'])

    def test_incomplete_failed_expired_and_unassigned_builds_cannot_pass(self):
        for changes in ({'processing': 'PROCESSING'}, {'processing': 'FAILED'},
                        {'internal': 'READY_FOR_BETA_TESTING'}, {'internal': 'MISSING_EXPORT_COMPLIANCE'},
                        {'expired': True}, {'group_count': 0}, {'found': False}, {'member': False}):
            with self.subTest(changes=changes):
                fixture = Fixture()
                for key, value in changes.items():
                    setattr(fixture, key, value)
                result = status.read_status(fixture, '1.0.5', '6')
                self.assertFalse(result['available_for_internal_testing'])
                if not fixture.found:
                    self.assertEqual(len(fixture.calls), 2)

    def test_incomplete_group_membership_cannot_confirm_availability(self):
        fixture = Fixture()
        fixture.next_page = True
        with self.assertRaises(status.StatusError):
            status.read_status(fixture, '1.0.5', '6')

    def test_mismatched_marketing_version_stops_without_checking_groups(self):
        fixture = Fixture()
        fixture.version = '1.0.4'
        with self.assertRaises(status.StatusError):
            status.read_status(fixture, '1.0.5', '6')
        self.assertEqual(len(fixture.calls), 2)

    def test_inputs_cannot_change_the_endpoint_or_become_shell_arguments(self):
        for version, build in [('1.0.5\n', '6'), ('1.0', '6'), ('1.0.5', '../7'),
                               ('1.0.5', '6; echo unsafe'), ('1.0.5', '0'), ('1.0.5', '06')]:
            with self.subTest(version=version, build=build), self.assertRaises(status.StatusError):
                status.inputs({'PURE_TESTFLIGHT_VERSION': version, 'PURE_TESTFLIGHT_BUILD_NUMBER': build})
        self.assertEqual(status.inputs({'PURE_TESTFLIGHT_VERSION': '1.0.5', 'PURE_TESTFLIGHT_BUILD_NUMBER': '6'}), ('1.0.5', '6'))

    def test_http_is_get_only_fixed_app_no_redirects_and_no_raw_errors(self):
        paths = []
        class Key:
            def token(self, path):
                paths.append(path)
                return 'synthetic-token-never-print'
        reader = status.AppleReader(Key())
        with patch.object(reader.opener, 'open', return_value=io.BytesIO(b'{"data":[]}')) as opened:
            reader.get('/v1/builds', {'filter[app]': status.APP_ID})
        request = opened.call_args.args[0]
        self.assertEqual(request.method, 'GET')
        self.assertIsNone(request.data)
        self.assertEqual(request.full_url, status.ORIGIN + paths[0])
        self.assertEqual(opened.call_args.kwargs['timeout'], 20)
        self.assertIsNone(status.NoRedirects().redirect_request(None, None, 302, None, None, 'https://outside.example'))
        for path, params in [('https://outside.example', {}), ('/v1/builds', {'filter[app]': 'other'}), ('/v1/betaTesters', {})]:
            with self.assertRaises(status.StatusError):
                reader.get(path, params)
        error = HTTPError(request.full_url, 403, 'private-response-do-not-echo', {}, io.BytesIO(b'private-body'))
        with patch.object(reader.opener, 'open', side_effect=error), self.assertRaises(status.StatusError) as caught:
            reader.get('/v1/builds', {'filter[app]': status.APP_ID})
        self.assertIn('HTTP 403', str(caught.exception))
        self.assertNotIn('private', str(caught.exception))
        self.assertIn('/v1/builds', str(caught.exception))
        for path, params in [(status.GROUP_BUILDS_PATH, {'limit': '200', 'filter[app]': 'other'}),
                             (status.GROUP_BUILDS_PATH.replace(status.EXPECTED_INTERNAL_GROUP_ID, BUILD_ID), {'limit': '200'})]:
            with self.assertRaises(status.StatusError):
                reader.get(path, params)

    def test_error_diagnostic_prints_only_fixed_path_and_known_parameter(self):
        class Key:
            def token(self, path):
                return 'synthetic-token-never-print'
        reader = status.AppleReader(Key())
        response = {'errors': [{'detail': 'private-response-never-print',
                                'source': {'parameter': 'filter[app]'}}]}
        error = HTTPError(status.ORIGIN, 400, 'private-title', {}, io.BytesIO(json.dumps(response).encode()))
        with patch.object(reader.opener, 'open', side_effect=error), self.assertRaises(status.StatusError) as caught:
            reader.get('/v1/builds', {'filter[app]': status.APP_ID})
        self.assertIn('parameter filter[app]', str(caught.exception))
        self.assertNotIn('private', str(caught.exception))

    def test_jwt_has_valid_p256_signature_short_lifetime_and_exact_get_scope(self):
        decode = lambda value: base64.urlsafe_b64decode(value + '=' * (-len(value) % 4))
        with tempfile.TemporaryDirectory() as folder:
            key_path, public_path = Path(folder) / 'fixture.p8', Path(folder) / 'fixture.pub'
            subprocess.run(['openssl', 'genpkey', '-algorithm', 'EC', '-pkeyopt', 'ec_paramgen_curve:P-256', '-out', str(key_path)],
                           check=True, capture_output=True, timeout=10)
            subprocess.run(['openssl', 'pkey', '-in', str(key_path), '-pubout', '-out', str(public_path)],
                           check=True, capture_output=True, timeout=10)
            key = status.TeamKey({'ASC_API_KEY_ID': 'TESTKEY123', 'ASC_API_ISSUER_ID': BUILD_ID,
                                  'ASC_API_PRIVATE_KEY': key_path.read_text()})
            with patch.object(status.time, 'time', return_value=1000):
                token = key.token('/v1/builds?filter%5Bapp%5D=' + status.APP_ID)
            header, payload, signature = token.split('.')
            claims = json.loads(decode(payload))
            self.assertEqual(json.loads(decode(header))['alg'], 'ES256')
            self.assertEqual(claims['exp'] - claims['iat'], 120)
            self.assertEqual(claims['scope'], ['GET /v1/builds?filter%5Bapp%5D=' + status.APP_ID])
            raw = decode(signature)
            self.assertEqual(len(raw), 64)
            integers = []
            for value in (raw[:32], raw[32:]):
                value = value.lstrip(b'\0') or b'\0'
                if value[0] & 0x80:
                    value = b'\0' + value
                integers.append(b'\x02' + bytes([len(value)]) + value)
            pair = b''.join(integers)
            der = b'\x30' + bytes([len(pair)]) + pair
            signature_path = Path(folder) / 'signature'
            signature_path.write_bytes(der)
            verified = subprocess.run(['openssl', 'dgst', '-sha256', '-verify', str(public_path), '-signature', str(signature_path)],
                                      input=(header + '.' + payload).encode(), capture_output=True, timeout=10)
            self.assertEqual(verified.returncode, 0)

    def test_main_emits_only_status_and_never_treats_pending_as_available(self):
        fixture = Fixture()
        fixture.internal = 'PROCESSING'
        environment = {'GITHUB_ACTIONS': 'true', 'GITHUB_EVENT_NAME': 'workflow_dispatch',
                       'PURE_TESTFLIGHT_VERSION': '1.0.5', 'PURE_TESTFLIGHT_BUILD_NUMBER': '6'}
        with patch.dict(os.environ, environment, clear=True), patch.object(status, 'TeamKey'), \
             patch.object(status, 'AppleReader', return_value=fixture), contextlib.redirect_stdout(io.StringIO()) as output:
            self.assertEqual(status.main(), 2)
        result = json.loads(output.getvalue().split('PURE_TESTFLIGHT_STATUS:', 1)[1])
        self.assertFalse(result['available_for_internal_testing'])
        self.assertNotIn('must-not-be-printed', output.getvalue())

    def test_workflow_is_manual_default_branch_read_only_and_uses_existing_environment(self):
        workflow = (Path(__file__).resolve().parents[1] / '.github/workflows/studio-testflight-status.yml').read_text()
        self.assertIn('on:\n  workflow_dispatch:', workflow)
        self.assertIn('github.event.repository.default_branch', workflow)
        self.assertIn('permissions:\n  contents: read', workflow)
        self.assertIn('environment: testflight', workflow)
        self.assertIn('runs-on: ubuntu-latest', workflow)
        for forbidden in ('push:', 'pull_request:', 'schedule:', 'upload-artifact', '--upload', 'xcodebuild'):
            self.assertNotIn(forbidden, workflow)
        before, reading = workflow.split('      - name: Read existing Apple', 1)
        self.assertNotIn('secrets.', before)
        self.assertEqual(reading.count('${{ secrets.'), 3)


if __name__ == '__main__':
    unittest.main()
