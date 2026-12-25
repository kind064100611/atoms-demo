"""Local business rules, no live accounts or shared database."""
import asyncio
import tempfile
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from fastapi import HTTPException
from pydantic import ValidationError
from routers import builder as b


async def check():
    owner = SimpleNamespace(id='local-fixture')
    spec = b.Definition(title='Reading', add='Add book', initial='Unread',
                        fields=[dict(key='book', label='Book')],
                        actions=[dict(key='finish', label='Finish', source='Unread', target='Read')])
    updated = b.Definition.model_validate(dict(spec.model_dump(),
        fields=[*spec.fields, dict(key='note', label='Note')],
        actions=[*spec.actions, dict(key='reread', label='Read again', source='Read', target='Unread', inputs=['note'])]))
    assert updated.compatible(spec) and not spec.compatible(updated)
    with tempfile.TemporaryDirectory() as folder, patch.object(b, 'ROOT', Path(folder)), patch.object(b, 'generate', side_effect=[spec, updated]):
        pid = (await b.create(b.Idea(text='Books'), owner))['id']
        await b.revise(pid, b.Change(text='Reading', revision=0), owner)
        row, = await b.mutate(pid, b.Operation(op='create', revision=1, values={'book':'Fiction A'}), owner)
        def transition(action, revision, version, **values):
            return b.mutate(pid, b.Operation(op='action', id=row['id'], version=version, revision=revision, action=action, values=values), owner)
        finished, = await transition('finish', 1, 1)
        assert finished['state'] == 'Read'
        try:
            await transition('finish', 1, 2)
            raise AssertionError('Repeat was accepted')
        except HTTPException as exc:
            assert exc.status_code == 409
        assert (await b.project(pid, owner))['records'] == [finished]
        await b.revise(pid, b.Change(text='Add note', revision=1), owner)
        assert (await b.project(pid, owner))['records'] == [finished]
        await transition('reread', 2, 2, note='Again')
        saved = await b.project(pid, owner)
        assert saved['records'][0]['values'] == {'book':'Fiction A','note':'Again'}
        try:
            b.Operation(op='unknown', revision=2)
            raise AssertionError('Unknown operation accepted')
        except ValidationError:
            pass
        assert saved == await b.project(pid, owner)
        await b.mutate(pid, b.Operation(op='update', revision=2, version=3, id=row['id'], values={'book':'Fiction B'}), owner)
        await b.mutate(pid, b.Operation(op='delete', revision=2, version=4, id=row['id']), owner)
        assert not (await b.project(pid, owner))['records']
        print('Local reading fixture: CRUD, repeat rejection (409), retained records, new action, invalid operation passed')


if __name__ == '__main__':
    asyncio.run(check())
