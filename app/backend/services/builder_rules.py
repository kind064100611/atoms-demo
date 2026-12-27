"""Static checks for source candidates. These are not an execution sandbox."""
from html.parser import HTMLParser
from typing import Annotated, Literal

import esprima
import tinycss2
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator


class Strict(BaseModel):
    model_config = ConfigDict(extra='forbid', strict=True)


class Document(HTMLParser):
    def __init__(self):
        super().__init__()
        self.stack = []
        self.tags = []

    def handle_starttag(self, tag, attrs):
        props = dict(attrs)
        if tag in {'iframe', 'object', 'embed', 'base', 'style', 'frame', 'portal'}:
            raise ValueError('Unsupported embedded content')
        if any(key.startswith('on') or key in {'style', 'action', 'formaction', 'http-equiv', 'srcset'} for key in props):
            raise ValueError('Use separate files without inline handlers or navigation')
        if tag == 'script':
            if props.get('src') != 'app.js' or 'script' in self.tags:
                raise ValueError('Expected one app.js reference')
        elif tag == 'link':
            if props.get('href') != 'styles.css' or props.get('rel') != 'stylesheet' or 'link' in self.tags:
                raise ValueError('Expected one styles.css reference')
        elif 'src' in props or 'href' in props:
            raise ValueError('Remote or extra resources are not supported')
        self.tags.append(tag)
        if tag not in {'area','br','col','hr','img','input','link','meta','param','source','track','wbr'}:
            self.stack.append(tag)

    def handle_startendtag(self, tag, attrs):
        size = len(self.stack)
        self.handle_starttag(tag, attrs)
        if len(self.stack) > size:
            self.stack.pop()

    def handle_endtag(self, tag):
        if not self.stack or self.stack.pop() != tag:
            raise ValueError('HTML tags do not match')

    def handle_data(self, data):
        if self.stack and self.stack[-1] == 'script' and data.strip():
            raise ValueError('Inline scripts are not supported')


def check_css(rules):
    for rule in rules:
        if rule.type == 'qualified-rule':
            declarations = tinycss2.parse_declaration_list(rule.content, skip_comments=True, skip_whitespace=True)
            if any(d.type != 'declaration' or not d.value for d in declarations):
                raise ValueError('Invalid CSS declaration')
        elif rule.type == 'at-rule' and rule.lower_at_keyword in {'media', 'keyframes', 'supports'} and rule.content:
            check_css(tinycss2.parse_rule_list(rule.content, skip_comments=True, skip_whitespace=True))
        else:
            raise ValueError('Invalid or unsupported CSS rule')


class Files(Strict):
    page: str = Field(alias='index.html', min_length=80, max_length=24000)
    css: str = Field(alias='styles.css', min_length=5, max_length=24000)
    js: str = Field(alias='app.js', min_length=30, max_length=48000)

    @model_validator(mode='after')
    def parse_files(self):
        doc = Document()
        doc.feed(self.page)
        doc.close()
        if doc.stack or not {'html','head','body','link','script'}.issubset(doc.tags):
            raise ValueError('Incomplete HTML or missing references')
        rules = tinycss2.parse_stylesheet(self.css, skip_comments=True, skip_whitespace=True)
        if not rules or self.css.count('{') != self.css.count('}') or 'url(' in self.css.lower():
            raise ValueError('Incomplete CSS or external resource')
        check_css(rules)
        try:
            tree = esprima.parseScript(self.js)
        except esprima.Error as exc:
            raise ValueError('Invalid ES2017 JavaScript') from exc
        if not tree.body or not any(s in self.js for s in ('addEventListener', 'onclick', 'oninput', 'onchange', 'onkeydown', 'onsubmit', 'onClick', 'onInput', 'onChange', 'onSubmit', 'onKeyDown', 'onPointerDown')):
            raise ValueError('Missing user interaction')
        return self


class Bundle(Strict):
    title: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]
    files: Files


Key = Annotated[str, StringConstraints(pattern=r'^[a-zA-Z][a-zA-Z0-9_]{0,47}$')]
Value = Annotated[str, StringConstraints(max_length=2000)]


class Operation(Strict):
    revision: int = Field(ge=1)
    op: Literal['create', 'update', 'delete']
    id: str = Field(default='', max_length=36)
    version: int = Field(default=0, ge=0)
    values: dict[Key, Value] = Field(default_factory=dict, max_length=32)

    @model_validator(mode='after')
    def valid_request(self):
        if self.op == 'create' and (self.id or self.version):
            raise ValueError('Creation uses server-assigned IDs')
        if self.op != 'create' and (not self.id or not self.version):
            raise ValueError('Record ID and version required')
        if (self.op == 'delete') == bool(self.values) or 'constructor' in self.values:
            raise ValueError('Invalid record payload')
        return self
