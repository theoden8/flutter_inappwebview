// Runs the Apple bridge script (stdin) in a fresh context whose WebKit
// message handler has been removed, as after InAppWebView.dispose(): its
// postMessage returns a rejected promise. Calls callHandler and prints what
// the page saw: unhandled rejections, and the pending handler entries left.

import vm from 'node:vm';

let script = '';
for await (const chunk of process.stdin) script += chunk;

let unhandled = 0;
process.on('unhandledRejection', () => unhandled++);

const context = vm.createContext({});
vm.runInContext(`
  var window = globalThis;
  window.top = window;
  var lastTimer = 0;
  window.setTimeout = function () { return ++lastTimer; };
  window.webkit = { messageHandlers: { callHandler: {
    postMessage: function () { return Promise.reject(new Error('InvalidAccessError')); }
  } } };
`, context);
vm.runInContext(script, context);
vm.runInContext("window.flutter_inappwebview.callHandler('onWindowBlur')", context);
await new Promise((resolve) => setTimeout(resolve, 50));

const pending = vm.runInContext(
  "Object.keys(window.flutter_inappwebview).filter(function (k) { return /^\\\\d+$/.test(k); })",
  context,
);
console.log(JSON.stringify({ unhandled, pending: Array.from(pending) }));
