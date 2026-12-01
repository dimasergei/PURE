#!/usr/bin/env python3
"""Offline boundary checks; never read production credentials or call Apple."""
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
from urllib.error import HTTPError, URLError

spec = importlib.util.spec_from_file_location('distribution', Path(__file__).with_name('studio-testflight-distribute.py'))
release = importlib.util.module_from_spec(spec)
spec.loader.exec_module(release)
status = release.status


class Fixture:
    def __init__(self):
        self.calls = []
        self.app_id, self.bundle_id = status.APP_ID, status.BUNDLE_ID
        self.build_id, self.version, self.number = release.BUILD_ID, release.VERSION, release.BUILD_NUMBER
        self.processing, self.audience, self.expired = 'VALID', 'INTERNAL_ONLY', False
        self.platform, self.internal = 'IOS', 'READY_FOR_BETA_TESTING'
        self.group_id, self.is_internal = status.EXPECTED_INTERNAL_GROUP_ID, True
        self.member, self.next_page = False, False

    def get(self, path, parameters):
        self.calls.append((path, parameters))
        if path == f'/v1/apps/{status.APP_ID}':
            return {'data': {'id': self.app_id, 'attributes': {'bundleId': self.bundle_id}}}
        if path == status.GROUP_BUILDS_PATH:
            return {'data': [{'type': 'builds', 'id': self.build_id}] if self.member else [],
                    'links': {'next': 'not-followed' if self.next_page else None}}
        assert parameters['filter[app]'] == status.APP_ID
        if path == '/v1/betaGroups':
            return {'data': [{'type': 'betaGroups', 'id': self.group_id,
                             'attributes': {'isInternalGroup': self.is_internal,
                                            'email': 'private-never-print@example.test'}}]}
        assert path == '/v1/builds'
        return {'data': [{'type': 'builds', 'id': self.build_id,
                         'attributes': {'version': self.number, 'processingState': self.processing,
                                        'expired': self.expired, 'buildAudienceType': self.audience},
                         'relationships': {'preReleaseVersion': {'data': {'type': 'preReleaseVersions', 'id': 'release'}},
                                           'buildBetaDetail': {'data': {'type': 'buildBetaDetails', 'id': 'detail'}}}}],
                'included': [{'type': 'preReleaseVersions', 'id': 'release',
                              'attributes': {'version': self.version, 'platform': self.platform}},
                             {'type': 'buildBetaDetails', 'id': 'detail',
                              'attributes': {'internalBuildState': self.internal}}]}


class Writer:
    def __init__(self, fixture, *, accepted=True, uncertain=False):
        self.fixture, self.accepted, self.uncertain = fixture, accepted, uncertain
        self.calls = 0

    def assign_verified_build(self):
        self.calls += 1
        if self.accepted:
            self.fixture.member, self.fixture.internal = True, 'IN_BETA_TESTING'
        if self.uncertain:
            raise status.StatusError('Internal-group assignment response was not confirmed. No write was retried.')


class DistributionTests(unittest.TestCase):
    def test_assignment_validates_the_exact_build_and_group_then_reads_availability(self):
        fixture = Fixture()
        writer = Writer(fixture)
        result = release.distribute(fixture, writer, release.VERSION, release.BUILD_NUMBER, wait=lambda _: None)
        self.assertEqual(writer.calls, 1)
        self.assertEqual(result['build_id'], release.BUILD_ID)
        self.assertTrue(result['available_for_internal_testing'])
        self.assertEqual(result['assignment_action'], 'assignment_requested')
        self.assertEqual(fixture.calls[1][1]['filter[preReleaseVersion.version]'], '1.0.6')
        self.assertEqual(fixture.calls[1][1]['filter[version]'], '7')
        self.assertEqual(sum(path == status.GROUP_BUILDS_PATH for path, _ in fixture.calls), 2)
        self.assertNotIn('private-never-print', json.dumps(result))

    def test_repeated_dispatch_skips_the_write_for_an_already_assigned_build(self):
        fixture = Fixture()
        fixture.member, fixture.internal = True, 'IN_BETA_TESTING'
        writer = Writer(fixture)
        result = release.distribute(fixture, writer, release.VERSION, release.BUILD_NUMBER)
        self.assertEqual(writer.calls, 0)
        self.assertEqual(result['assignment_action'], 'already_assigned')
        self.assertTrue(result['available_for_internal_testing'])

    def test_all_identity_eligibility_and_complete_membership_gates_precede_any_write(self):
        for change in ({'app_id': 'other'}, {'bundle_id': 'other'}, {'build_id': '11111111-1111-4111-8111-111111111111'},
                       {'version': '1.0.5'}, {'number': '6'}, {'platform': 'MAC_OS'},
                       {'expired': True}, {'expired': None}, {'expired': 0}, {'processing': 'PROCESSING'},
                       {'processing': 'FAILED'}, {'audience': 'APP_STORE_ELIGIBLE'},
                       {'internal': 'MISSING_EXPORT_COMPLIANCE'}, {'group_id': 'another-group'},
                       {'is_internal': False}, {'is_internal': None}, {'next_page': True}):
            with self.subTest(change=change):
                fixture = Fixture()
                for key, value in change.items():
                    setattr(fixture, key, value)
                writer = Writer(fixture)
                with self.assertRaises(status.StatusError):
                    release.distribute(fixture, writer, release.VERSION, release.BUILD_NUMBER)
                self.assertEqual(writer.calls, 0)

    def test_other_version_or_build_inputs_cannot_select_a_different_release(self):
        for version, number in [('1.0.5', '6'), ('1.0.6', '8'), ('1.0.6\n', '7'), ('1.0.6', '../7')]:
            fixture = Fixture()
            writer = Writer(fixture)
            with self.subTest(version=version, build=number), self.assertRaises(status.StatusError):
                release.distribute(fixture, writer, version, number)
            self.assertEqual(fixture.calls, [])
            self.assertEqual(writer.calls, 0)

    def test_uncertain_response_is_verified_without_a_second_post(self):
        for accepted in (True, False):
            fixture = Fixture()
            writer = Writer(fixture, accepted=accepted, uncertain=True)
            waits = []
            result = release.distribute(fixture, writer, release.VERSION, release.BUILD_NUMBER, wait=waits.append)
            self.assertEqual(writer.calls, 1)
            self.assertEqual(result['available_for_internal_testing'], accepted)
            self.assertEqual(result['assignment_action'], 'assignment_unconfirmed')
            self.assertEqual(waits, [] if accepted else [5, 5, 5])
            self.assertEqual(sum(path == '/v1/builds' for path, _ in fixture.calls), 2 if accepted else 5)

    def test_writer_sends_one_fixed_relationship_payload_and_bounded_request(self):
        class Key:
            def assignment_token(self):
                return 'synthetic-token-never-print'
        class Response:
            status = 204
            def __enter__(self):
                return self
            def __exit__(self, *_):
                return False
        writer = release.AppleWriter(Key())
        self.assertTrue(any(isinstance(handler, status.NoRedirects) for handler in writer.opener.handlers))
        self.assertIsNone(status.NoRedirects().redirect_request(None, None, 307, '', {}, 'https://outside.example'))
        with patch.object(writer.opener, 'open', return_value=Response()) as opening:
            writer.assign_verified_build()
        opening.assert_called_once()
        request = opening.call_args.args[0]
        self.assertEqual(opening.call_args.kwargs, {'timeout': 20})
        self.assertEqual(request.full_url, status.ORIGIN + status.GROUP_BUILDS_PATH)
        self.assertEqual(request.method, 'POST')
        self.assertEqual(json.loads(request.data), {'data': [{'type': 'builds', 'id': release.BUILD_ID}]})
        self.assertEqual(request.get_header('Content-type'), 'application/json')

    def test_failed_read_after_assignment_cannot_claim_nothing_changed_or_repeat_the_write(self):
        fixture = Fixture()
        writer = Writer(fixture)
        original = fixture.get
        def failing_read(path, parameters):
            if writer.calls:
                raise status.StatusError('Apple status could not be read. No changes were made.')
            return original(path, parameters)
        fixture.get = failing_read
        with self.assertRaises(status.StatusError) as caught:
            release.distribute(fixture, writer, release.VERSION, release.BUILD_NUMBER)
        self.assertEqual(writer.calls, 1)
        self.assertTrue(fixture.member)
        self.assertNotIn('No changes were made', str(caught.exception))
        self.assertIn('read-only status workflow', str(caught.exception))

    def test_http_redirect_or_transport_errors_never_echo_sensitive_details_or_retry(self):
        class Key:
            def assignment_token(self):
                return 'synthetic-token-never-print'
        for error in (HTTPError('https://private.example', 307, 'private-title', {}, io.BytesIO(b'private-response')),
                      HTTPError('https://private.example', 403, 'private-title', {}, io.BytesIO(b'private-response')),
                      URLError('private-token-in-message')):
            writer = release.AppleWriter(Key())
            with patch.object(writer.opener, 'open', side_effect=error) as opening, self.assertRaises(status.StatusError) as caught:
                writer.assign_verified_build()
            opening.assert_called_once()
            self.assertNotIn('private', str(caught.exception))
            self.assertNotIn('synthetic', str(caught.exception))

    def test_post_token_is_short_lived_fixed_scoped_and_does_not_change_get_tokens(self):
        decode = lambda value: base64.urlsafe_b64decode(value + '=' * (-len(value) % 4))
        with tempfile.TemporaryDirectory() as directory:
            key_path = Path(directory) / 'fixture.p8'
            subprocess.run(['openssl', 'genpkey', '-algorithm', 'EC', '-pkeyopt', 'ec_paramgen_curve:P-256', '-out', str(key_path)],
                           check=True, capture_output=True, timeout=10)
            key = release.DistributionKey({'ASC_API_KEY_ID': 'TESTKEY123', 'ASC_API_ISSUER_ID': release.BUILD_ID,
                                          'ASC_API_PRIVATE_KEY': key_path.read_text()})
            with patch.object(release.time, 'time', return_value=1000):
                token = key.assignment_token()
                read_token = key.token('/v1/builds?filter%5Bapp%5D=' + status.APP_ID)
            header, payload, signature = token.split('.')
            claims = json.loads(decode(payload))
            self.assertEqual(json.loads(decode(header))['alg'], 'ES256')
            self.assertEqual(claims['scope'], ['POST ' + status.GROUP_BUILDS_PATH])
            self.assertEqual(claims['exp'] - claims['iat'], 120)
            self.assertEqual(len(decode(signature)), 64)
            self.assertEqual(json.loads(decode(read_token.split('.')[1]))['scope'],
                             ['GET /v1/builds?filter%5Bapp%5D=' + status.APP_ID])

    def test_manual_main_branch_guard_precedes_credentials(self):
        for change in ({'GITHUB_EVENT_NAME': 'push'}, {'GITHUB_REF': 'refs/heads/topic'},
                       {'PURE_TESTFLIGHT_DEFAULT_BRANCH': 'topic'}, {'PURE_TESTFLIGHT_BUILD_NUMBER': '8'}):
            environment = {'GITHUB_ACTIONS': 'true', 'GITHUB_EVENT_NAME': 'workflow_dispatch',
                           'GITHUB_REF': 'refs/heads/main', 'PURE_TESTFLIGHT_DEFAULT_BRANCH': 'main',
                           'PURE_TESTFLIGHT_VERSION': '1.0.6', 'PURE_TESTFLIGHT_BUILD_NUMBER': '7', **change}
            with patch.dict(os.environ, environment, clear=True), patch.object(release, 'DistributionKey') as key, \
                 self.assertRaises(status.StatusError):
                release.main()
            key.assert_not_called()

    def test_workflow_exposes_only_the_existing_testflight_environment_to_the_assignment_step(self):
        text = (Path(__file__).resolve().parents[1] / '.github/workflows/studio-testflight-distribute.yml').read_text()
        for required in ('on:\n  workflow_dispatch:', 'github.event.repository.default_branch',
                         'permissions:\n  contents: read', 'environment: testflight',
                         'group: pure-studio-testflight', 'cancel-in-progress: false', 'timeout-minutes: 10'):
            self.assertIn(required, text)
        for forbidden in ('push:', 'pull_request:', 'schedule:', 'upload-artifact', 'xcodebuild', '--upload'):
            self.assertNotIn(forbidden, text)
        before, assignment = text.split('      - name: Assign the verified build', 1)
        self.assertNotIn('secrets.', before)
        self.assertEqual(assignment.count('${{ secrets.'), 3)


if __name__ == '__main__':
    unittest.main()
