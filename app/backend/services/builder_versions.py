"""Pure source transforms; model code is never imported or evaluated here."""
import hashlib
import json
import re
import esprima
from fastapi import HTTPException
from services.builder_layout import layout


FILES = {'app.js', 'styles.css', 'index.html'}
MOUNT = '\n;mount(React.createElement(App));'


def artifact(version):
    files = version.get('files')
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


def validate_change(previous, files, framework, repair):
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
