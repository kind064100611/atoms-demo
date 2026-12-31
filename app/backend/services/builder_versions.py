"""Pure source transforms; model code is never imported or evaluated here."""
import hashlib
import json
import re
import esprima
from fastapi import HTTPException
from services.builder_layout import layout


FILES = {'app.js', 'styles.css', 'index.html'}
SANDBOX_FILES = {'index.html', 'styles.css', 'app.js', 'server.js', 'manifest.json'}
MOUNT = '\n;mount(React.createElement(App));'


def is_sandbox(files):
    return isinstance(files, dict) and set(files) == SANDBOX_FILES


def _normalized_manifest(version):
    from services.builder_rules import check_manifest

    return json.dumps(check_manifest(version['files']['manifest.json']), separators=(',', ':'), sort_keys=True)


def profile_for(version):
    """Each revision carries its immutable runtime profile; V5 revisions use the pinned historical one."""
    from services.builder_runner import V5_PROFILE

    profile = version.get('profile')
    return profile if isinstance(profile, dict) else V5_PROFILE


def artifact(version):
    files = version.get('files')
    if is_sandbox(files):
        profile = profile_for(version)
        interpreter = profile['interpreter']
        framework = version.get('framework', 'vanilla')
        out = {
            **files,
            'framework': framework,
            'app.js': files['app.js'] + (MOUNT if framework == 'react' else ''),
            'manifest.json': _normalized_manifest(version),
            'interpreter': {
                'name': interpreter['name'],
                'version': interpreter['version'],
                'sha256': interpreter['sha256'],
                'abi': interpreter['abi'],
            },
            'policy': profile['policy'],
        }
        if 'mount' in profile:
            out['mount'] = profile['mount']
        return out
    if not files or set(files) != FILES:
        return None
    framework = version.get('framework', 'vanilla')
    return {**files, 'framework': framework, 'app.js': files['app.js'] + (MOUNT if framework == 'react' else '')}


def digest(version):
    data = json.dumps([version['files'], artifact(version)], sort_keys=True).encode()
    return hashlib.sha256(data).hexdigest()


def metadata(p, revision, version):
    if (revision == 1 and p.get('starter')) or not artifact(version):
        return None
    checksum = digest(version)
    if version.get('digest', checksum) != checksum:
        raise HTTPException(409, 'Revision integrity check failed.')
    return dict(revision=revision, title=version['title'], framework=version.get('framework', 'vanilla'),
                key=f"{p['id']}:{revision}:{checksum}")


def executable(version):
    """A sandbox revision runs only under the current runtime profile."""
    from services.builder_runner import runtime_profile

    if not is_sandbox(version.get('files')):
        return True
    return profile_for(version) == runtime_profile()


def selected(p, key):
    for n, version in enumerate(p['versions'], 1):
        item = metadata(p, n, version)
        if item and item['key'] == key:
            return n, version
    raise HTTPException(404, 'Saved revision not found.')


def syntax(js):
    def clean(node):
        if isinstance(node, dict):
            return {k: clean(v) for k, v in node.items() if k != 'raw'}
        if isinstance(node, list):
            return [clean(v) for v in node if v.get('type') != 'EmptyStatement'] if all(isinstance(v, dict) for v in node) else list(map(clean, node))
        return node
    return clean(esprima.parseScript(js).toDict())


def validate_sandbox(previous, files, framework):
    from services.builder_rules import check_manifest, check_server

    if not is_sandbox(files):
        raise ValueError('Sandbox bundle needs index.html, styles.css, app.js, server.js and manifest.json')
    if not isinstance(files['server.js'], str):
        raise ValueError('server.js must be text')
    check_server(files['server.js'])
    manifest = check_manifest(files['manifest.json'])
    if framework == 'vanilla' and any(t.type == 'Identifier' and t.value in ('React', 'ReactDOM') for t in esprima.tokenize(files['app.js'])):
        raise ValueError('Vanilla mode requires plain JavaScript without React APIs')
    if not previous or not is_sandbox(previous.get('files')):
        return
    old = previous['files']
    if old == files:
        raise ValueError('Source unchanged. Retest the action or specify the failing step and expected behavior')
    if (syntax(old['server.js']) == syntax(files['server.js']) and syntax(old['app.js']) == syntax(files['app.js'])
            and layout(old) == layout(files) and json.dumps(check_manifest(old['manifest.json']), sort_keys=True) == json.dumps(manifest, sort_keys=True)):
        raise ValueError('Source unchanged. Retest the action or specify the failing step and expected behavior')


def validate_change(previous, files, framework, repair, sandbox=False):
    if sandbox:
        validate_sandbox(previous, files, framework)
        return
    tree = syntax(files['app.js'])
    if framework == 'vanilla' and any(t.type=='Identifier' and t.value in ('React','ReactDOM') for t in esprima.tokenize(files['app.js'])):
        raise ValueError('Vanilla mode requires plain JavaScript without React APIs')
    if framework == 'react':
        calls = set()
        aliases = set()
        def visit(node):
            if isinstance(node, list):
                for child in node:
                    visit(child)
            if not isinstance(node, dict):
                return
            if node.get('type') == 'VariableDeclarator':
                init = node.get('init') or {}
                if init.get('object', {}).get('name') == 'React' and init.get('property', {}).get('name') == 'createElement':
                    aliases.add(node['id'].get('name'))
            if node.get('type') == 'CallExpression':
                callee = node['callee']
                if callee.get('name') and callee['name'] in aliases:
                    calls.add('createElement')
                if callee.get('object', {}).get('name') == 'React':
                    calls.add(callee.get('property', {}).get('name'))
            if node.get('type') == 'Identifier' and node.get('name') in ('document', 'mount', 'innerHTML', 'dangerouslySetInnerHTML'):
                raise ValueError('Use React rendering only; no document or mount calls')
            for child in node.values():
                visit(child)
        visit(tree)
        if not ('createElement' in calls and calls.intersection({'useState','useReducer'}) and
                any(n['type']=='FunctionDeclaration' and n['id']['name']=='App' for n in tree['body']) and
                re.search(r'''id=["']root["']''', files['index.html'])):
            raise ValueError('Require #root, function App(), React.createElement and React state')
    if not previous or set(previous.get('files', {})) != FILES:
        return
    old = previous['files']
    if old == files or (syntax(old['app.js']) == tree and layout(old) == layout(files)):
        raise ValueError('Source unchanged. Retest the action or specify the failing step and expected behavior')
