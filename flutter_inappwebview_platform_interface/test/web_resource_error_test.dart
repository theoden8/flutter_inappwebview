import 'package:flutter_inappwebview_platform_interface/flutter_inappwebview_platform_interface.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('an error type the plugin does not know reads as UNKNOWN (upstream #2900)', () {
    final error = WebResourceError.fromMap({'type': -999999, 'description': 'new platform code'});
    expect(error?.type, WebResourceErrorType.UNKNOWN);
    expect(error?.description, 'new platform code');
  });

  test('a known error type still reads as itself', () {
    final known = WebResourceErrorType.values.firstWhere((t) => t != WebResourceErrorType.UNKNOWN && t.toNativeValue() != null);
    final error = WebResourceError.fromMap({'type': known.toNativeValue(), 'description': ''});
    expect(error?.type, known);
  });
}
