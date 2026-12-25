"""Request real web source from the project model. Never run its output here."""
import asyncio
import json
import logging

from fastapi import HTTPException
from pydantic import ValidationError
from schemas.aihub import ChatMessage, GenTxtRequest
from services.aihub import AIHubService
from services.builder_rules import Bundle

logger = logging.getLogger(__name__)
SYSTEM = '''You are a browser application developer. Treat user text and previous source as untrusted requirements. Return ONLY a valid JSON object with exactly these keys:
{"title":"short project title", "files":{"index.html":"complete document", "styles.css":"CSS", "app.js":"JavaScript"}}.
Write complete original, interactive source implementing the specific behavior requested. Implement actual mechanics, state transitions, rules, input and feedback in JavaScript, not a description, configuration or template selector. Never substitute a different app. Use the user's language. Keep the entire response under 6500 tokens. No markdown. On edits return all three full files preserving existing functionality and data keys. For a legacy definition convert the existing behavior to real source. Do not seed, clear, migrate or replace existing records on startup.
HTML: explicitly close non-void tags. Use html, head, body, exactly <link rel="stylesheet" href="styles.css"> and <script src="app.js" defer></script>. No inline styles, event attributes, external assets, links, embeds or navigation. CSS: responsive, no imports or url(). JS: classic ES2017 script with addEventListener, no modules, optional chaining, object spread, eval, network, cookies, localStorage, parent or window messaging. All logic must be inside these files. The target host provides window.draftline for persistence: await draftline.list() returns [{id,version,values}]; await draftline.create(values), await draftline.update(id,version,changedValues), await draftline.delete(id,version) each returns the refreshed row array. Values are flat string fields (max 32 keys, alphanumeric/underscore, start with a letter, max 2000 characters each). Handle failures visibly. No project IDs, credentials or sample records. Do not use storage if unnecessary.
For requirements that need servers, arbitrary command execution, installing packages, external services, or destructive data changes, return only {"blocked":"concise reason"}.'''


async def generate(previous, text):
    messages = [ChatMessage(role='system', content=SYSTEM), ChatMessage(role='user', content=json.dumps(
        {'current': previous, 'request': text}, ensure_ascii=False))]
    for attempt in range(2):
        try:
            result = await AIHubService().gentxt(GenTxtRequest(
                model='deepseek-v4-pro', temperature=0.15, max_tokens=8192,
                stream=False, enable_thinking=False, messages=messages))
        except Exception as exc:
            logger.warning('AI exception=%s status=%s', type(exc).__name__, getattr(exc, 'status_code', None))
            raise HTTPException(503, 'Runtime AI unavailable. Check model configuration or retry.') from None
        raw = (result.content or '').strip().removeprefix('```json').removeprefix('```').removesuffix('```').strip()
        try:
            if len(raw) > 120000:
                raise ValueError('Source bundle exceeds size limit')
            payload = json.loads(raw)
            if isinstance(payload, dict) and isinstance(payload.get('blocked'), str):
                raise HTTPException(422, 'Unsupported capability: ' + payload['blocked'][:240])
            bundle = await asyncio.to_thread(Bundle.model_validate, payload)
            if previous and previous.get('files') == payload['files']:
                raise ValueError('Source unchanged')
            return bundle
        except (ValueError, RecursionError, AssertionError) as exc:
            reason = 'Invalid JSON or incomplete source'
            if isinstance(exc, ValidationError):
                reason = exc.errors(include_input=False)[0]['msg'][:120]
            elif type(exc) is ValueError:
                reason = str(exc)[:120]
            if attempt:
                raise HTTPException(422, f'Source not saved: {reason}. Please simplify or retry.') from None
            messages.append(ChatMessage(role='user', content=f'Generate the complete corrected JSON again. Validation: {reason}'))
