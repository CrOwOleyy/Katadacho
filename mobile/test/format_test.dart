import 'package:flutter_test/flutter_test.dart';
import 'package:katadacho_mobile/ui/format.dart';

void main() {
  test('formatBytes writes small sizes in bytes', () {
    expect(formatBytes(0), '0 B');
    expect(formatBytes(1023), '1023 B');
  });

  test('formatBytes picks the unit and keeps one decimal when it helps', () {
    expect(formatBytes(1024), '1 KB');
    expect(formatBytes(1536), '1.5 KB');
    expect(formatBytes(5 * 1024 * 1024), '5 MB');
    expect(formatBytes(150 * 1024 * 1024), '150 MB');
    expect(formatBytes(2 * 1024 * 1024 * 1024), '2 GB');
  });
}
