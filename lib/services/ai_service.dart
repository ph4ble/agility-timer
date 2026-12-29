import 'dart:async';
import 'dart:convert';
import 'dart:io';

import '../models/training_config.dart';

class AiPlanResult {
  final String title;
  final String summary;
  final TrainingConfig config;
  final List<String> tips;
  final bool isAi;
  final String? model;

  AiPlanResult({
    required this.title,
    required this.summary,
    required this.config,
    required this.tips,
    required this.isAi,
    this.model,
  });
}

class AiReviewResult {
  final String rating;
  final String summary;
  final List<String> highlights;
  final String suggestion;
  final TrainingConfig nextConfig;
  final bool isAi;
  final String? model;

  AiReviewResult({
    required this.rating,
    required this.summary,
    required this.highlights,
    required this.suggestion,
    required this.nextConfig,
    required this.isAi,
    this.model,
  });
}

class AiService {
  static const String baseUrl = String.fromEnvironment(
    'AGILITY_AI_BASE_URL',
    defaultValue: 'https://agility.ph4ble.top',
  );

  static Future<Map<String, dynamic>?> _postJson(
    String path,
    Map<String, dynamic> body,
  ) async {
    final client = HttpClient();
    client.connectionTimeout = const Duration(seconds: 12);
    try {
      final uri = Uri.parse('$baseUrl$path');
      final request = await client.postUrl(uri).timeout(const Duration(seconds: 12));
      request.headers.set(HttpHeaders.contentTypeHeader, 'application/json; charset=utf-8');
      request.headers.set('X-Client-Platform', 'android');
      final bytes = utf8.encode(jsonEncode({...body, 'client': 'android'}));
      request.add(bytes);
      final response = await request.close().timeout(const Duration(seconds: 16));
      final text = await response.transform(utf8.decoder).join();
      if (response.statusCode >= 200 && response.statusCode < 300) {
        final decoded = jsonDecode(text);
        if (decoded is Map<String, dynamic> && decoded['ok'] == true) {
          return decoded;
        }
      }
      return null;
    } catch (_) {
      return null;
    } finally {
      client.close(force: true);
    }
  }

  static TrainingMode _parseMode(dynamic value, TrainingMode fallback) {
    switch (value?.toString()) {
      case 'free':
        return TrainingMode.free;
      case 'timed':
        return TrainingMode.timed;
      case 'progressive':
        return TrainingMode.progressive;
      case 'interval':
        return TrainingMode.interval;
      default:
        return fallback;
    }
  }

  static SignalSoundType _parseSound(dynamic value, SignalSoundType fallback) {
    switch (value?.toString()) {
      case 'tone':
        return SignalSoundType.tone;
      case 'voiceDirection':
        return SignalSoundType.voiceDirection;
      default:
        return fallback;
    }
  }

  static int _clampInt(dynamic v, int min, int max, int fallback) {
    final n = v is num ? v.round() : int.tryParse(v?.toString() ?? '');
    if (n == null) return fallback;
    return n.clamp(min, max);
  }

  static TrainingConfig _parseConfig(Map<String, dynamic>? raw, TrainingConfig base) {
    if (raw == null) return base;
    final minBeats = _clampInt(raw['minBeatsToChange'], 2, 16, base.minBeatsToChange);
    final maxBeats = _clampInt(raw['maxBeatsToChange'], minBeats, 32, base.maxBeatsToChange);
    final dirCountRaw = _clampInt(raw['directionCount'], 2, 4, base.directionCount);
    return TrainingConfig(
      bpm: _clampInt(raw['bpm'], 40, 500, base.bpm),
      minBeatsToChange: minBeats,
      maxBeatsToChange: maxBeats,
      directionCount: dirCountRaw,
      trainingDuration: Duration(
        minutes: _clampInt(raw['trainingDuration'], 1, 60, base.trainingDuration.inMinutes),
      ),
      mode: _parseMode(raw['mode'], base.mode),
      intervalWorkSeconds: _clampInt(raw['intervalWorkSeconds'], 5, 300, base.intervalWorkSeconds),
      intervalRestSeconds: _clampInt(raw['intervalRestSeconds'], 5, 120, base.intervalRestSeconds),
      intervalRounds: _clampInt(raw['intervalRounds'], 1, 20, base.intervalRounds),
      signalSoundType: _parseSound(raw['signalSoundType'], base.signalSoundType),
      enableRandomBpm: raw['enableRandomBpm'] is bool ? raw['enableRandomBpm'] as bool : base.enableRandomBpm,
      randomBpmPercent: _clampInt(raw['randomBpmPercent'], 5, 30, base.randomBpmPercent),
      regularVolume: base.regularVolume,
      signalVolume: base.signalVolume,
    );
  }

  static Future<AiPlanResult> generatePlan({
    required String sport,
    required String level,
    required int durationMinutes,
    String goal = '',
    TrainingConfig? baseConfig,
  }) async {
    final base = baseConfig ?? TrainingConfig();
    final data = await _postJson('/api/ai/plan', {
      'sport': sport,
      'level': level,
      'durationMinutes': durationMinutes,
      'goal': goal,
    });

    if (data != null) {
      final rawConfig = data['config'] is Map<String, dynamic>
          ? data['config'] as Map<String, dynamic>
          : null;
      final tips = (data['tips'] is List)
          ? (data['tips'] as List).map((e) => e.toString()).take(4).toList()
          : <String>[];
      return AiPlanResult(
        title: (data['title'] ?? '$sport AI 方案').toString(),
        summary: (data['summary'] ?? '').toString(),
        config: _parseConfig(rawConfig, base),
        tips: tips,
        isAi: data['source'] == 'ai',
        model: data['model']?.toString(),
      );
    }

    return _buildOfflinePlan(
      sport: sport,
      level: level,
      durationMinutes: durationMinutes,
      goal: goal,
      base: base,
    );
  }

  static Future<AiReviewResult> generateReview({
    required TrainingConfig config,
    required int durationSeconds,
    required int signalCount,
    required int avgBpm,
  }) async {
    final data = await _postJson('/api/ai/review', {
      'mode': config.mode.name,
      'durationSeconds': durationSeconds,
      'signalCount': signalCount,
      'avgBpm': avgBpm,
      'directionCount': config.directionCount,
      'enableRandomBpm': config.enableRandomBpm,
    });

    if (data != null) {
      final rawNext = data['nextConfig'] is Map<String, dynamic>
          ? data['nextConfig'] as Map<String, dynamic>
          : null;
      final highlights = (data['highlights'] is List)
          ? (data['highlights'] as List).map((e) => e.toString()).take(3).toList()
          : <String>[];
      return AiReviewResult(
        rating: (data['rating'] ?? '训练达标').toString(),
        summary: (data['summary'] ?? '').toString(),
        highlights: highlights,
        suggestion: (data['suggestion'] ?? '').toString(),
        nextConfig: _parseConfig(rawNext, config),
        isAi: data['source'] == 'ai',
        model: data['model']?.toString(),
      );
    }

    return _buildOfflineReview(
      config: config,
      durationSeconds: durationSeconds,
      signalCount: signalCount,
      avgBpm: avgBpm,
    );
  }

  static AiPlanResult _buildOfflinePlan({
    required String sport,
    required String level,
    required int durationMinutes,
    required String goal,
    required TrainingConfig base,
  }) {
    final offset = level.contains('新手') ? -20 : (level.contains('竞技') ? 25 : 0);
    var mode = TrainingMode.interval;
    var bpm = 120 + offset;
    var dirCount = 4;
    var minBeats = 4;
    var maxBeats = 8;
    var randomBpm = false;
    var sound = SignalSoundType.voiceDirection;

    if (sport.contains('拳击') || sport.contains('格斗')) {
      mode = TrainingMode.interval;
      bpm = 140 + offset;
      dirCount = 4;
      minBeats = 3;
      maxBeats = 6;
      randomBpm = offset >= 0;
    } else if (sport.contains('羽毛球') || sport.contains('网球')) {
      mode = TrainingMode.timed;
      bpm = 115 + offset;
      dirCount = 4;
      minBeats = 4;
      maxBeats = 7;
    } else if (sport.contains('篮球') || sport.contains('足球')) {
      mode = TrainingMode.interval;
      bpm = 125 + offset;
      dirCount = 3;
      minBeats = 3;
      maxBeats = 7;
    } else if (sport.contains('康复')) {
      mode = TrainingMode.free;
      bpm = (70 + (offset < 0 ? offset : 0)).clamp(55, 100);
      dirCount = 2;
      minBeats = 6;
      maxBeats = 10;
      sound = SignalSoundType.tone;
    } else if (sport.contains('折返') || sport.contains('冲刺')) {
      mode = TrainingMode.progressive;
      bpm = 135 + offset;
      dirCount = 2;
      minBeats = 4;
      maxBeats = 8;
      sound = SignalSoundType.tone;
    }

    final cfg = TrainingConfig(
      bpm: bpm.clamp(40, 500),
      minBeatsToChange: minBeats,
      maxBeatsToChange: maxBeats,
      directionCount: dirCount,
      trainingDuration: Duration(minutes: durationMinutes.clamp(1, 60)),
      mode: mode,
      intervalWorkSeconds: 30,
      intervalRestSeconds: 15,
      intervalRounds: ((durationMinutes * 60) / 45).round().clamp(3, 12),
      signalSoundType: sound,
      enableRandomBpm: randomBpm,
      randomBpmPercent: 10,
      regularVolume: base.regularVolume,
      signalVolume: base.signalVolume,
    );

    return AiPlanResult(
      title: '$sport · $level离线方案',
      summary: goal.isNotEmpty
          ? '围绕「$goal」生成的 ${cfg.bpm} BPM 本地模板方案（离线兜底）。'
          : '针对 $sport（$level）生成的 ${cfg.bpm} BPM 敏捷训练方案（离线兜底）。',
      config: cfg,
      tips: [
        '前脚掌着地保持重心微降，先稳住节拍再加速变向。',
        '每 $minBeats–$maxBeats 拍做好随时变向启动准备。',
        '训练结束后放松小腿与踝关节。',
      ],
      isAi: false,
    );
  }

  static AiReviewResult _buildOfflineReview({
    required TrainingConfig config,
    required int durationSeconds,
    required int signalCount,
    required int avgBpm,
  }) {
    final nextBpm = (avgBpm + (durationSeconds >= 120 ? 10 : 5)).clamp(40, 500);
    final nextConfig = TrainingConfig(
      bpm: nextBpm,
      minBeatsToChange: config.minBeatsToChange,
      maxBeatsToChange: config.maxBeatsToChange,
      directionCount: config.directionCount,
      trainingDuration: config.trainingDuration,
      mode: config.mode,
      intervalWorkSeconds: config.intervalWorkSeconds,
      intervalRestSeconds: config.intervalRestSeconds,
      intervalRounds: config.intervalRounds,
      signalSoundType: config.signalSoundType,
      enableRandomBpm: avgBpm >= 120 ? true : config.enableRandomBpm,
      randomBpmPercent: config.randomBpmPercent,
      regularVolume: config.regularVolume,
      signalVolume: config.signalVolume,
    );

    final rating = durationSeconds >= 180 && avgBpm >= 120
        ? '高强度表现'
        : (durationSeconds >= 60 ? '稳健达标' : '热身起步');

    return AiReviewResult(
      rating: rating,
      summary: '本次完成 ${durationSeconds ~/ 60}分${durationSeconds % 60}秒训练，变向 $signalCount 次，平均 $avgBpm BPM（离线复盘）。',
      highlights: [
        '保持了 $avgBpm BPM 节奏并完成 $signalCount 次随机方向切换。',
      ],
      suggestion: '下次可尝试提升至 $nextBpm BPM 继续巩固反应速度。',
      nextConfig: nextConfig,
      isAi: false,
    );
  }
}
