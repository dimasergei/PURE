#!/usr/bin/env python3
"""Read-only Apple processing and internal-group check for the existing PURE app.

Apple API references:
https://developer.apple.com/documentation/appstoreconnectapi/get-v1-builds
https://developer.apple.com/documentation/appstoreconnectapi/get-v1-betagroups
https://developer.apple.com/documentation/appstoreconnectapi/internalbetastate
https://developer.apple.com/documentation/appstoreconnectapi/generating-tokens-for-api-requests
"""
import base64
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import re
import ssl
import subprocess
import sys
import tempfile
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import build_opener, HTTPSHandler, HTTPRedirectHandler, ProxyHandler, Request

APP_ID = '6841474194'
BUNDLE_ID = 'com.getpurelabs.Pure'
EXPECTED_INTERNAL_GROUP_ID = 'd5f54b3d-ab1f-4631-bb1b-5f0902958b4c'
GROUP_BUILDS_PATH = f'/v1/betaGroups/{EXPECTED_INTERNAL_GROUP_ID}/relationships/builds'
ORIGIN = 'https://api.appstoreconnect.apple.com'
SECRET_NAMES = ('ASC_API_PRIVATE_KEY', 'ASC_API_KEY_ID', 'ASC_API_ISSUER_ID')
UUID = re.compile(r'[a-fA-F0-9]{8}(?:-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}')
PROCESSING = {'PROCESSING', 'FAILED', 'INVALID', 'VALID'}
INTERNAL = {'PROCESSING', 'PROCESSING_EXCEPTION', 'MISSING_EXPORT_COMPLIANCE',
            'READY_FOR_BETA_TESTING', 'IN_BETA_TESTING', 'EXPIRED', 'IN_EXPORT_COMPLIANCE_REVIEW'}


class StatusError(Exception):
    """Messages are fixed/sanitized; never include Apple bodies or credentials."""


def require(condition, message):
    if not condition:
        raise StatusError(message)


def inputs(environment):
    version = environment.get('PURE_TESTFLIGHT_VERSION', '')
    build = environment.get('PURE_TESTFLIGHT_BUILD_NUMBER', '')
    require(re.fullmatch(r'(?:0|[1-9][0-9]{0,2})(?:\.(?:0|[1-9][0-9]{0,2})){2}', version),
            'Version must contain three numeric components.')
    require(re.fullmatch(r'[1-9][0-9]{0,3}', build), 'Build must be an integer from 1 to 9999.')
    return version, build


def b64(value):
    return base64.urlsafe_b64encode(value).rstrip(b'=').decode('ascii')


def jose_signature(der):
    # OpenSSL performs ECDSA. Convert its small P-256 DER pair to JWT's r || s.
    require(8 <= len(der) <= 72 and der[0] == 0x30 and der[1] == len(der) - 2,
            'Could not encode the Apple authorization signature.')
    offset, values = 2, []
    for _ in range(2):
        require(offset + 2 <= len(der) and der[offset] == 2, 'Invalid authorization signature.')
        length = der[offset + 1]
        value = der[offset + 2:offset + 2 + length]
        require(1 <= length <= 33 and len(value) == length and not value[0] & 0x80,
                'Invalid authorization signature.')
        if len(value) > 1 and value[0] == 0:
            require(value[1] & 0x80, 'Invalid authorization signature.')
            value = value[1:]
        require(len(value) <= 32, 'Invalid authorization signature.')
        values.append(value.rjust(32, b'\0'))
        offset += 2 + length
    require(offset == len(der), 'Invalid authorization signature.')
    return b''.join(values)


class TeamKey:
    def __init__(self, environment):
        self.key_id = environment.get('ASC_API_KEY_ID', '').strip()
        self.issuer = environment.get('ASC_API_ISSUER_ID', '').strip()
        self.pem = environment.get('ASC_API_PRIVATE_KEY', '').strip().replace('\r\n', '\n')
        require(re.fullmatch(r'[A-Z0-9]{10}', self.key_id) and UUID.fullmatch(self.issuer),
                'The existing App Store Connect team key configuration is incomplete.')
        require(len(self.pem) < 16384 and re.fullmatch(
            r'-----BEGIN PRIVATE KEY-----\n[A-Za-z0-9+/=\n]+\n-----END PRIVATE KEY-----', self.pem),
            'The existing App Store Connect private key is unavailable.')

    def token(self, request_path):
        now = int(time.time())
        header = {'alg': 'ES256', 'kid': self.key_id, 'typ': 'JWT'}
        payload = {'iss': self.issuer, 'iat': now, 'exp': now + 120,
                   'aud': 'appstoreconnect-v1', 'scope': ['GET ' + request_path]}
        signing = '.'.join(b64(json.dumps(value, separators=(',', ':')).encode())
                           for value in (header, payload)).encode('ascii')
        with tempfile.TemporaryDirectory(prefix='pure-testflight-status-') as directory:
            key = Path(directory) / 'key.p8'
            fd = os.open(key, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
            with os.fdopen(fd, 'w') as handle:
                handle.write(self.pem + '\n')
            environment = {k: v for k, v in os.environ.items() if k not in SECRET_NAMES}
            signed = subprocess.run(['openssl', 'dgst', '-sha256', '-sign', str(key)],
                                    input=signing, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                                    env=environment, timeout=10, check=False)
            require(signed.returncode == 0, 'Could not sign the read-only Apple request.')
        return signing.decode('ascii') + '.' + b64(jose_signature(signed.stdout))


class NoRedirects(HTTPRedirectHandler):
    def redirect_request(self, *_args, **_kwargs):
        return None


class AppleReader:
    def __init__(self, key):
        self.key = key
        self.opener = build_opener(ProxyHandler({}), HTTPSHandler(context=ssl.create_default_context()), NoRedirects())

    def get(self, path, parameters):
        require(path in (f'/v1/apps/{APP_ID}', '/v1/builds', '/v1/betaGroups', GROUP_BUILDS_PATH),
                'Unsupported status endpoint.')
        if path in ('/v1/builds', '/v1/betaGroups'):
            require(parameters.get('filter[app]') == APP_ID, 'Status reads must target the PURE app.')
        if path == GROUP_BUILDS_PATH:
            require(parameters == {'limit': '200'}, 'Only the expected internal group may be checked.')
        request_path = path + '?' + urlencode(parameters)
        request = Request(ORIGIN + request_path, method='GET', headers={
            'Accept': 'application/json', 'Authorization': 'Bearer ' + self.key.token(request_path)})
        try:
            with self.opener.open(request, timeout=20) as response:
                data = response.read(524289)
                require(len(data) <= 524288, 'Apple status response exceeded the expected size.')
                value = json.loads(data)
        except HTTPError as error:
            # Name the fixed endpoint and an already known query parameter only.
            # Never echo response details, values, tokens or names.
            parameter = ''
            try:
                diagnostic = json.loads(error.read(8192))
                for item in diagnostic.get('errors', [])[:3]:
                    candidate = item.get('source', {}).get('parameter')
                    if candidate in parameters:
                        parameter = f' (parameter {candidate})'
                        break
            except (ValueError, TypeError, AttributeError, OSError):
                pass
            raise StatusError(f'Apple status GET {path} failed with HTTP {int(error.code)}{parameter}. No access was changed.') from None
        except (URLError, TimeoutError, OSError, ValueError):
            raise StatusError('Apple status could not be read within the bounded request. No changes were made.') from None
        require(isinstance(value, dict), 'Apple returned an unexpected status format.')
        return value


def read_status(reader, version, build_number):
    app = reader.get(f'/v1/apps/{APP_ID}', {'fields[apps]': 'bundleId'})
    require(app.get('data', {}).get('id') == APP_ID and
            app.get('data', {}).get('attributes', {}).get('bundleId') == BUNDLE_ID,
            'Apple app identity does not match PURE.')
    result = {'app_id': APP_ID, 'bundle_id': BUNDLE_ID, 'version': version, 'build': build_number,
              'checked_at': datetime.now(timezone.utc).isoformat(), 'found': False,
              'processing_state': 'NOT_FOUND', 'internal_state': 'UNKNOWN',
              'internal_group_count': 0, 'expected_internal_group_assigned': False,
              'available_for_internal_testing': False}
    response = reader.get('/v1/builds', {
        'filter[app]': APP_ID, 'filter[version]': build_number,
        'filter[preReleaseVersion.version]': version, 'filter[preReleaseVersion.platform]': 'IOS',
        'include': 'preReleaseVersion,buildBetaDetail',
        'fields[builds]': 'version,processingState,expired,buildAudienceType,preReleaseVersion,buildBetaDetail',
        'fields[preReleaseVersions]': 'version,platform',
        'fields[buildBetaDetails]': 'internalBuildState', 'limit': '2'})
    builds = response.get('data')
    require(isinstance(builds, list) and len(builds) <= 1 and not response.get('links', {}).get('next'),
            'The requested build could not be identified uniquely.')
    if not builds:
        return result
    build = builds[0]
    require(build.get('type') == 'builds' and UUID.fullmatch(build.get('id', '')),
            'Apple returned an invalid build identity.')
    attributes = build.get('attributes', {})
    included = {(row.get('type'), row.get('id')): row.get('attributes', {}) for row in response.get('included', [])}
    relationships = build.get('relationships', {})
    prerelease = relationships.get('preReleaseVersion', {}).get('data') or {}
    release = included.get((prerelease.get('type'), prerelease.get('id')), {})
    require(attributes.get('version') == build_number and release.get('version') == version and release.get('platform') == 'IOS',
            'Apple build version does not match the requested release.')
    detail = relationships.get('buildBetaDetail', {}).get('data') or {}
    beta = included.get((detail.get('type'), detail.get('id')), {})
    processing, internal = attributes.get('processingState'), beta.get('internalBuildState')
    result.update(found=True, build_id=build['id'],
                  processing_state=processing if processing in PROCESSING else 'UNKNOWN',
                  internal_state=internal if internal in INTERNAL else 'UNKNOWN',
                  expired=attributes.get('expired') is True,
                  audience=attributes.get('buildAudienceType') if attributes.get('buildAudienceType') in
                  {'INTERNAL_ONLY', 'APP_STORE_ELIGIBLE'} else 'UNKNOWN')
    groups = reader.get('/v1/betaGroups', {
        'filter[app]': APP_ID, 'filter[isInternalGroup]': 'true',
        'fields[betaGroups]': 'isInternalGroup', 'limit': '200'})
    require(isinstance(groups.get('data'), list) and not groups.get('links', {}).get('next'),
            'Internal group status was incomplete.')
    expected_group = any(
        group.get('type') == 'betaGroups' and group.get('id') == EXPECTED_INTERNAL_GROUP_ID
        and group.get('attributes', {}).get('isInternalGroup') is True for group in groups['data'])
    if expected_group:
        membership = reader.get(GROUP_BUILDS_PATH, {'limit': '200'})
        require(isinstance(membership.get('data'), list) and not membership.get('links', {}).get('next'),
                'The expected internal group build list was incomplete.')
        result['expected_internal_group_assigned'] = any(
            row.get('type') == 'builds' and row.get('id') == build['id'] for row in membership['data'])
        result['internal_group_count'] = int(result['expected_internal_group_assigned'])
    result['available_for_internal_testing'] = (processing == 'VALID' and internal == 'IN_BETA_TESTING'
                                               and attributes.get('expired') is False
                                               and result['expected_internal_group_assigned'])
    return result


def main():
    require(os.environ.get('GITHUB_ACTIONS') == 'true' and os.environ.get('GITHUB_EVENT_NAME') == 'workflow_dispatch',
            'Use the manual read-only GitHub TestFlight status workflow.')
    version, build = inputs(os.environ)
    result = read_status(AppleReader(TeamKey(os.environ)), version, build)
    # Only this small allowlist is emitted. No raw response, group names, tester
    # identities, private key, JWT, or exception diagnostics reach the log.
    print('PURE_TESTFLIGHT_STATUS:' + json.dumps(result, sort_keys=True))
    summary = ('## PURE TestFlight status (read only)\n\n'
               f'- Version: {version}; build: {build}\n'
               f'- Processing: {result["processing_state"]}\n'
               f'- Internal state: {result["internal_state"]}\n'
               f'- Associated internal groups: {result["internal_group_count"]}\n'
               f'- Expected internal group assigned: {str(result["expected_internal_group_assigned"]).lower()}\n'
               f'- Available for internal testing: {str(result["available_for_internal_testing"]).lower()}\n')
    if os.environ.get('GITHUB_STEP_SUMMARY'):
        with open(os.environ['GITHUB_STEP_SUMMARY'], 'a') as handle:
            handle.write(summary)
    return 0 if result['available_for_internal_testing'] else 2


if __name__ == '__main__':
    try:
        sys.exit(main())
    except StatusError as error:
        print('TestFlight status not verified: ' + str(error), file=sys.stderr)
        sys.exit(1)
    except Exception:
        print('TestFlight status not verified. No changes were made; no private diagnostics were printed.', file=sys.stderr)
        sys.exit(1)
