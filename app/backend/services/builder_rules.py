from datetime import date
from decimal import Decimal, InvalidOperation
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

Label = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=72)]
Key = Annotated[str, StringConstraints(pattern=r'^[a-z][a-z0-9_]{0,31}$')]


class Strict(BaseModel):
    model_config = ConfigDict(extra='forbid', strict=True)


class Column(Strict):
    key: Key
    label: Label
    kind: Literal['text', 'number', 'date'] = 'text'
    required: bool = True


class Action(Strict):
    key: Key
    label: Label
    source: Label
    target: Label
    inputs: list[Key] = Field(default_factory=list, max_length=5)


class Definition(Strict):
    title: Label
    add: Label
    initial: Label
    fields: list[Column] = Field(min_length=1, max_length=12)
    actions: list[Action] = Field(default_factory=list, max_length=10)

    def bindings(self):
        return {key for action in self.actions for key in action.inputs}

    @model_validator(mode='after')
    def coherent(self):
        keys = {f.key for f in self.fields}
        if len(keys) != len(self.fields) or 'constructor' in keys or not keys - self.bindings():
            raise ValueError('Invalid form')
        if len({a.key for a in self.actions}) != len(self.actions):
            raise ValueError('Duplicate action')
        reachable = {self.initial}
        for _ in self.actions:
            reachable.update(a.target for a in self.actions if a.source in reachable)
        for a in self.actions:
            if (a.source not in reachable or a.source == a.target or not keys.issuperset(a.inputs)
                    or len(set(a.inputs)) != len(a.inputs)):
                raise ValueError('Invalid binding')
        return self

    def compatible(self, old):
        fields = {f.key: f.kind for f in self.fields}
        actions = {a.key: a for a in self.actions}
        return (self.initial == old.initial and all(
            fields.get(f.key) == f.kind and (f.key in self.bindings()) == (f.key in old.bindings())
            for f in old.fields) and all(
            a.key in actions and actions[a.key].source == a.source and actions[a.key].target == a.target
            and set(a.inputs).issubset(actions[a.key].inputs) for a in old.actions))


class Operation(Strict):
    revision: int = Field(ge=1)
    op: Literal['create', 'update', 'delete', 'action']
    id: str = Field(default='', max_length=36)
    version: int = Field(default=0, ge=0)
    action: str = Field(default='', max_length=32)
    values: dict[Key, Annotated[str, StringConstraints(max_length=300)]] = Field(default_factory=dict, max_length=12)


def apply(spec: Definition, request: Operation, previous: dict | None):
    if (request.op == 'create') != (previous is None) or request.version != (previous or {}).get('version', 0):
        raise ValueError('This record changed. Reload and try again.')
    state = previous['state'] if previous else spec.initial
    data = dict(previous['values']) if previous else {}
    allowed = {f.key for f in spec.fields} - spec.bindings()
    if request.op == 'action':
        action = next((a for a in spec.actions if a.key == request.action and a.source == state), None)
        if not action:
            raise ValueError('Action not available in this state.')
        state, allowed = action.target, set(action.inputs)
    elif request.action:
        raise ValueError('Unexpected action.')
    if request.op == 'delete' and not request.values:
        return None
    if request.op == 'delete' or not allowed.issuperset(request.values):
        raise ValueError('Unexpected fields.')
    for f in spec.fields:
        if f.key not in allowed:
            continue
        value = request.values.get(f.key, '').strip()
        if not value and (f.required or request.op == 'action'):
            raise ValueError(f'{f.label} is required.')
        try:
            if value and f.kind == 'number' and not Decimal(value).is_finite():
                raise ValueError()
            if value and f.kind == 'date':
                date.fromisoformat(value)
        except (InvalidOperation, ValueError):
            raise ValueError(f'Invalid {f.label}.') from None
        data[f.key] = value
    return dict(state=state, values=data, version=request.version + 1)
