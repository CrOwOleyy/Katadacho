import 'package:flutter_test/flutter_test.dart';
import 'package:katadacho_mobile/app/news.dart';
import 'package:katadacho_mobile/protocol/katadacho_client.dart';

PcStatus agents(List<(String, String, String)> threads) => PcStatus(
      t3State: 'connected',
      threads: [for (final (id, status, event) in threads) AgentThread(id: id, event: event, title: 'Task $id', project: 'web', status: status)],
    );

SharedFile file(String id) => SharedFile(id: id, name: '$id.png', size: 1, createdMs: 0);

void main() {
  test('announces nothing on the first reading', () {
    expect(newsBetween(before: null, now: agents([('a', 'approval', '1')]), filesBefore: null, filesNow: [file('f')]), isEmpty);
  });

  test('sums the PC up for the widget', () {
    final status = agents([('a', 'approval', '1'), ('b', 'working', '1'), ('c', 'working', '1'), ('d', 'done', '1')]);
    expect(summaryOf(pcName: 'Desk', online: false, status: status), (title: 'Desk', line: 'Looking for your PC...', agents: ''));
    expect(summaryOf(pcName: 'Desk', online: true, status: status), (title: 'Desk', line: 'Connected', agents: '1 agent needs you, 2 working'));
  });

  test('announces agents that changed and new files', () {
    final news = newsBetween(
      before: agents([('a', 'working', '1'), ('b', 'done', '1'), ('c', 'approval', '1')]),
      now: agents([('a', 'done', '1'), ('b', 'done', '1'), ('c', 'approval', '2'), ('d', 'input', '1'), ('e', 'done', '1')]),
      filesBefore: [file('old')],
      filesNow: [file('old'), file('new')],
    );
    expect(news.map((n) => '${n.title}: ${n.body}'), [
      'Task a: Finished',
      'Task c: Needs your approval',
      'Task d: Has a question for you',
      'From your PC: new.png is ready to download',
    ]);
  });
}
