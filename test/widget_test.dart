import 'package:flutter_test/flutter_test.dart';

import 'package:agility_timer/main.dart';

void main() {
  testWidgets('AgilityTimerApp renders home screen with AI Coach button', (WidgetTester tester) async {
    await tester.pumpWidget(const AgilityTimerApp());

    expect(find.text('敏捷训练计时器'), findsOneWidget);
    expect(find.text('AI 教练'), findsOneWidget);
    expect(find.text('开 始 训 练'), findsOneWidget);
  });
}
