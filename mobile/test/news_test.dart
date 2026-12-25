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
