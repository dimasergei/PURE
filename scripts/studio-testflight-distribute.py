#!/usr/bin/env python3
"""Assign only the verified PURE 1.0.6 (7) build to its existing internal group.

https://developer.apple.com/documentation/appstoreconnectapi/post-v1-betagroups-_id_-relationships-builds
https://developer.apple.com/documentation/appstoreconnectapi/betagroupbuildslinkagesrequest
"""
import importlib.util
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time
from urllib.error import HTTPError, URLError
from urllib.request import Request

spec = importlib.util.spec_from_file_location('pure_testflight_status', Path(__file__).with_name('studio-testflight-status.py'))
status = importlib.util.module_from_spec(spec)
spec.loader.exec_module(status)
VERSION, BUILD_NUMBER = '1.0.6', '7'
BUILD_ID = 'c0b434b8-1c0d-40a3-ab5d-b297db57b6dc'


class DistributionKey(status.TeamKey):
    def assignment_token(self):
        # Inherited token() remains GET-only; this separate JWT can write only
        # the fixed internal group's builds relationship for 120 seconds.
        now = int(time.time())
        header = {'alg': 'ES256', 'kid': self.key_id, 'typ': 'JWT'}
        payload = {'iss': self.issuer, 'iat': now, 'exp': now + 120,
                   'aud': 'appstoreconnect-v1', 'scope': ['POST ' + status.GROUP_BUILDS_PATH]}
        signing = '.'.join(status.b64(json.dumps(value, separators=(',', ':')).encode())
                           for value in (header, payload)).encode('ascii')
        with tempfile.TemporaryDirectory(prefix='pure-testflight-distribute-') as directory:
            key = Path(directory) / 'key.p8'
            fd = os.open(key, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
            with os.fdopen(fd, 'w') as handle:
                handle.write(self.pem + '\n')
            environment = {k: v for k, v in os.environ.items() if k not in status.SECRET_NAMES}
            signed = subprocess.run(['openssl', 'dgst', '-sha256', '-sign', str(key)],
                                    input=signing, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                                    env=environment, timeout=10, check=False)
            status.require(signed.returncode == 0, 'Could not sign the internal-group assignment request.')
        return signing.decode('ascii') + '.' + status.b64(status.jose_signature(signed.stdout))


class AppleWriter:
    def __init__(self, key):
        self.key = key
        self.opener = status.AppleReader(key).opener

    def assign_verified_build(self):
        # Accept no endpoint, resource, extra build, tester or notification
        # input. Deliberately never retry this mutation automatically.
        payload = {'data': [{'type': 'builds', 'id': BUILD_ID}]}
        request = Request(status.ORIGIN + status.GROUP_BUILDS_PATH, method='POST',
                          data=json.dumps(payload, separators=(',', ':')).encode('utf-8'),
                          headers={'Accept': 'application/json', 'Content-Type': 'application/json',
                                   'Authorization': 'Bearer ' + self.key.assignment_token()})
        try:
            with self.opener.open(request, timeout=20) as response:
                status.require(response.status == 204, 'Apple did not confirm the internal-group assignment.')
        except HTTPError as error:
            raise status.StatusError(f'Internal-group assignment returned HTTP {int(error.code)}. No write was retried.') from None
        except (URLError, TimeoutError, OSError):
            raise status.StatusError('Internal-group assignment response was not confirmed. No write was retried.') from None


class EligibilityReader:
    """Check raw expiry and exact group identity before normalized status."""
    def __init__(self, reader):
        self.reader = reader
        self.build_verified = self.group_verified = False

    def get(self, path, parameters):
        value = self.reader.get(path, parameters)
        if path == '/v1/builds':
            builds = value.get('data')
            status.require(isinstance(builds, list) and len(builds) == 1,
                           'The verified uploaded build was not found uniquely.')
            build = builds[0]
            attributes = build.get('attributes', {})
            status.require(build.get('type') == 'builds' and build.get('id') == BUILD_ID
                           and attributes.get('processingState') == 'VALID'
                           and attributes.get('expired') is False
                           and attributes.get('buildAudienceType') == 'INTERNAL_ONLY',
                           'The uploaded build is not the verified valid, unexpired, internal-only build.')
            self.build_verified = True
        elif path == '/v1/betaGroups':
            groups = value.get('data')
            status.require(isinstance(groups, list) and not value.get('links', {}).get('next')
                           and any(group.get('type') == 'betaGroups'
                                   and group.get('id') == status.EXPECTED_INTERNAL_GROUP_ID
                                   and group.get('attributes', {}).get('isInternalGroup') is True
                                   for group in groups),
                           'The existing PURE internal group could not be verified.')
            self.group_verified = True
        return value


def read_eligible(reader, version, build_number):
    status.require((version, build_number) == (VERSION, BUILD_NUMBER),
                   'This workflow can assign only the verified PURE 1.0.6 (7) release.')
    proof = EligibilityReader(reader)
    result = status.read_status(proof, version, build_number)
    status.require(proof.build_verified and proof.group_verified
                   and result['internal_state'] in ('READY_FOR_BETA_TESTING', 'IN_BETA_TESTING'),
                   'The verified build is not ready for internal testing.')
    return result


def distribute(reader, writer, version, build_number, *, attempts=4, wait=time.sleep):
    status.require(isinstance(attempts, int) and 1 <= attempts <= 4, 'Status verification attempts are bounded.')
    result = read_eligible(reader, version, build_number)
    action, diagnostic = 'already_assigned', None
    if not result['expected_internal_group_assigned']:
        action = 'assignment_requested'
        try:
            writer.assign_verified_build()
        except status.StatusError as error:
            # A response can be lost after Apple accepts the relationship.
            # Observe only; never repeat the POST in this invocation.
            action, diagnostic = 'assignment_unconfirmed', str(error)
    if not result['available_for_internal_testing']:
        for index in range(attempts):
            if index:
                wait(5)
            try:
                result = read_eligible(reader, version, build_number)
            except status.StatusError:
                raise status.StatusError('The assignment check did not complete. Use the read-only status workflow before another assignment; no write was retried.') from None
            if result['available_for_internal_testing']:
                break
    result = dict(result, assignment_action=action)
    if diagnostic:
        result['assignment_diagnostic'] = diagnostic
    return result


def main():
    status.require(os.environ.get('GITHUB_ACTIONS') == 'true'
                   and os.environ.get('GITHUB_EVENT_NAME') == 'workflow_dispatch'
                   and os.environ.get('PURE_TESTFLIGHT_DEFAULT_BRANCH') == 'main'
                   and os.environ.get('GITHUB_REF') == 'refs/heads/main',
                   'Use the manual default-branch internal-distribution workflow.')
    version, build = status.inputs(os.environ)
    status.require((version, build) == (VERSION, BUILD_NUMBER),
                   'This workflow can assign only the verified PURE 1.0.6 (7) release.')
    key = DistributionKey(os.environ)
    result = distribute(status.AppleReader(key), AppleWriter(key), version, build)
    print('PURE_TESTFLIGHT_DISTRIBUTION:' + json.dumps(result, sort_keys=True))
    summary = ('## PURE internal TestFlight distribution\n\n'
               f'- Version: {version}; build: {build}\n'
               f'- Assignment action: {result["assignment_action"]}\n'
               f'- Processing: {result["processing_state"]}\n'
               f'- Internal state: {result["internal_state"]}\n'
               f'- Expected internal group assigned: {str(result["expected_internal_group_assigned"]).lower()}\n'
               f'- Available for internal testing: {str(result["available_for_internal_testing"]).lower()}\n')
    if os.environ.get('GITHUB_STEP_SUMMARY'):
        with open(os.environ['GITHUB_STEP_SUMMARY'], 'a') as handle:
            handle.write(summary)
    return 0 if result['available_for_internal_testing'] else 2


if __name__ == '__main__':
    try:
        sys.exit(main())
    except status.StatusError as error:
        print('Internal TestFlight distribution not verified: ' + str(error), file=sys.stderr)
        sys.exit(1)
    except Exception:
        print('Internal TestFlight distribution not verified. Check the read-only status before another assignment; no private diagnostics were printed.', file=sys.stderr)
        sys.exit(1)
