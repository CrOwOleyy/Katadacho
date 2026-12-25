import '../protocol/katadacho_client.dart';

/// Something worth a notification on the phone.
typedef News = ({String title, String body});

/// What a status of T3 Code says in a notification. The other statuses are not worth one.
const agentNews = {
  'approval': 'Needs your approval',
  'input': 'Has a question for you',
  'done': 'Finished',
  'failed': 'Failed',
  'limited': 'Stopped by the usage limit',
};

/// What changed between two readings of the PC, as notifications. Nothing is announced on the first reading.
/// Same rules as the island (`src/features/t3code/news.ts`).
List<News> newsBetween({
  required PcStatus? before,
  required PcStatus now,
  required List<SharedFile>? filesBefore,
  required List<SharedFile> filesNow,
}) {
  final news = <News>[];
  if (before != null) {
    final old = {for (final thread in before.threads) thread.id: thread};
    for (final thread in now.threads) {
      final label = agentNews[thread.status];
      if (label == null) continue;
      final previous = old[thread.id];
      // A thread seen for the first time may be an old one coming back to the list: only a request is sure to be new.
      final fresh = previous == null
          ? thread.status == 'approval' || thread.status == 'input'
          : previous.status != thread.status || previous.event != thread.event;
      if (fresh) news.add((title: thread.title.isEmpty ? 'T3 Code' : thread.title, body: label));
    }
  }
  if (filesBefore != null) {
    final known = {for (final file in filesBefore) file.id};
    for (final file in filesNow) {
      if (!known.contains(file.id)) news.add((title: 'From your PC', body: '${file.name} is ready to download'));
    }
  }
  return news;
}

/// What the lasting notification and the home screen widget say about the PC.
typedef PcSummary = ({String title, String line, String agents});

PcSummary summaryOf({required String? pcName, required bool online, required PcStatus? status}) {
  final title = pcName ?? 'Katadacho';
  if (!online || status == null) return (title: title, line: 'Looking for your PC...', agents: '');
  final system = status.system;
  final count = <String, int>{};
  for (final thread in status.threads) {
    count[thread.status] = (count[thread.status] ?? 0) + 1;
  }
  final waiting = (count['approval'] ?? 0) + (count['input'] ?? 0);
  final working = count['working'] ?? 0;
  return (
    title: title,
    line: system == null ? 'Connected' : 'CPU ${system.cpu.round()} %, memory ${system.ramPercent.round()} %',
    agents: [
      if (waiting > 0) '$waiting ${waiting == 1 ? 'agent needs' : 'agents need'} you',
      if (working > 0) '$working working',
      if (status.activities.isNotEmpty) '${status.activities.length} in progress',
    ].join(', '),
  );
}
