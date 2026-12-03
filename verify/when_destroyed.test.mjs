import { test } from 'node:test';
import assert from 'node:assert/strict';
import { broken, obligations, read } from './when_destroyed.mjs';

const srcs = read();

test('the fork answers whenWebViewDestroyed only once the view is gone (PROXY-008)', () => {
  assert.deepEqual(broken(srcs), []);
});

// Each obligation caught by one mistake that breaks it alone.
const plants = [
  ['android', 'answers at once only when no view is live or being disposed',
    '!DESTROYING.contains(id) && findById(id) == null', 'findById(id) == null'],
  ['android', 'dispose marks the view destroying before it leaves the live set',
    'DESTROYING.add(id);\n      LIVE_WEB_VIEWS.remove(id);', 'LIVE_WEB_VIEWS.remove(id);\n      DESTROYING.add(id);'],
  ['android', 'waiters are answered after the view is destroyed',
    'super.destroy();\n', ''],
  ['android', 'only whenDestroyed and destroy touch the waiters',
    'DESTROYING.add(id);', 'DESTROYING.add(id); DESTROY_WAITERS.remove(id);'],
  ['android', 'the dispose client reaches destroy when about:blank loads or the renderer goes',
    'public void onPageFinished(WebView view, String url) {\n        destroy();', 'public void onPageFinished(WebView view, String url) {\n'],
  ['androidManager', 'the channel call goes to whenDestroyed, answered at once only with no id',
    'InAppWebView.whenDestroyed(id, result);', 'result.success(true);'],
  ['linux', 'answers at once only when no view has the id',
    '|| platform_views_.find(idOpt.value()) == platform_views_.end()', ''],
  ['linux', 'waiters are answered after the view is erased',
    'void InAppWebViewManager::DisposeWebView(int64_t texture_id) {', 'void InAppWebViewManager::DisposeWebView(int64_t texture_id) {\n  RespondDestroyed(texture_id);'],
  ['linux', 'waiters still parked when the manager goes are answered',
    'fl_method_call_respond_success(call, result, nullptr);\n      g_object_unref(call);\n    }\n  }\n  destroy_waiters_.clear();',
    'g_object_unref(call);\n    }\n  }\n  destroy_waiters_.clear();'],
];

test('every obligation has a plant', () => {
  const planted = new Set(plants.map(([p, n]) => `${p}: ${n}`));
  for (const [p, list] of Object.entries(obligations)) for (const [n] of list) assert.ok(planted.has(`${p}: ${n}`), `${p}: ${n}`);
});

for (const [platform, name, from, to] of plants) {
  test(`caught: ${platform}: ${name}`, () => {
    assert.ok(srcs[platform].includes(from), `the plant's anchor is gone: ${from}`);
    const planted = { ...srcs, [platform]: srcs[platform].replace(from, to) };
    assert.deepEqual(broken(planted), [`${platform}: ${name}`]);
  });
}
