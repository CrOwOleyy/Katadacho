import 'package:flutter/services.dart';
import 'package:home_widget/home_widget.dart';

import 'news.dart';

PcSummary? _shown;

/// Updates the home screen widget, when what it says changed.
Future<void> publishWidget(PcSummary summary) async {
  if (summary == _shown) return;
  _shown = summary;
  try {
    await HomeWidget.saveWidgetData('title', summary.title);
    await HomeWidget.saveWidgetData('line', summary.line);
    await HomeWidget.saveWidgetData('agents', summary.agents);
    await HomeWidget.updateWidget(qualifiedAndroidName: 'com.katadacho.katadacho_mobile.KatadachoWidget');
  } on PlatformException {
    // No widget on the home screen, or none possible: nothing to update.
  } on MissingPluginException {
    // Same.
  }
}
