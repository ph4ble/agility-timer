import 'package:flutter/material.dart';

import '../models/training_config.dart';
import '../services/ai_service.dart';
import '../widgets/bpm_control.dart';
import 'training_screen.dart';

class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key});

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  int _bpm = 100;
  int _minBeats = 4;
  int _maxBeats = 8;
  int _directionCount = 2;
  int _durationMinutes = 3;
  TrainingMode _mode = TrainingMode.free;
  SignalSoundType _soundType = SignalSoundType.tone;
  bool _randomBpm = false;
  int _randomBpmPercent = 10;
  int _intervalWorkSeconds = 30;
  int _intervalRestSeconds = 10;
  int _intervalRounds = 5;

  @override
  Widget build(BuildContext context) {
    // Compute flex ratios so sections with more content get more space
    int randomFlex = _randomBpm ? 3 : 1;
    int modeFlex;
    switch (_mode) {
      case TrainingMode.interval:
        modeFlex = 5;
        break;
      case TrainingMode.timed:
        modeFlex = 4;
        break;
      default:
        modeFlex = 3;
    }

    return Scaffold(
      backgroundColor: const Color(0xFF1A1A2E),
      appBar: AppBar(
        title: const Text('敏捷训练计时器', style: TextStyle(fontSize: 18)),
        backgroundColor: Colors.transparent,
        elevation: 0,
        centerTitle: true,
        toolbarHeight: 44,
        actions: [
          Padding(
            padding: const EdgeInsets.only(right: 10),
            child: TextButton.icon(
              onPressed: _openAiCoachSheet,
              icon: const Icon(Icons.auto_awesome, size: 16, color: Color(0xFF00E5FF)),
              label: const Text(
                'AI 教练',
                style: TextStyle(
                  color: Color(0xFF00E5FF),
                  fontSize: 13,
                  fontWeight: FontWeight.bold,
                ),
              ),
              style: TextButton.styleFrom(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                backgroundColor: const Color(0x2200E5FF),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
              ),
            ),
          ),
        ],
      ),
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 14),
          child: Column(
            children: [
              const SizedBox(height: 4),
              // BPM control
              Container(
                padding: const EdgeInsets.fromLTRB(12, 6, 12, 8),
                decoration: BoxDecoration(
                  color: const Color(0xFF16213E),
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: Colors.white12),
                ),
                child: BpmControl(bpm: _bpm, onChanged: (v) => setState(() => _bpm = v)),
              ),
              const SizedBox(height: 6),
              // 4 settings sections
              Expanded(
                flex: 2,
                child: _buildSection('变向信号间隔', Icons.shuffle, _buildBeatRange()),
              ),
              const SizedBox(height: 6),
              Expanded(
                flex: 3,
                child: _buildSection('方向 & 声音', Icons.directions_run, _buildDirectionSound()),
              ),
              const SizedBox(height: 6),
              Expanded(
                flex: randomFlex,
                child: _buildSection('随机变速', Icons.speed, _buildRandomBpm()),
              ),
              const SizedBox(height: 6),
              Expanded(
                flex: modeFlex,
                child: _buildSection('训练模式', Icons.fitness_center, _buildMode()),
              ),
              const SizedBox(height: 8),
              // Start button
              SizedBox(
                width: double.infinity,
                height: 48,
                child: ElevatedButton(
                  onPressed: _startTraining,
                  style: ElevatedButton.styleFrom(
                    backgroundColor: const Color(0xFFE91E63),
                    foregroundColor: Colors.white,
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                    textStyle: const TextStyle(fontSize: 19, fontWeight: FontWeight.bold),
                  ),
                  child: const Text('开 始 训 练'),
                ),
              ),
              const SizedBox(height: 6),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildSection(String title, IconData icon, Widget content) {
    return ClipRRect(
      borderRadius: BorderRadius.circular(12),
      child: Container(
        width: double.infinity,
        padding: const EdgeInsets.fromLTRB(10, 8, 10, 8),
        decoration: BoxDecoration(
          color: const Color(0xFF16213E),
          border: Border.all(color: Colors.white12),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Icon(icon, color: Colors.white54, size: 13),
                const SizedBox(width: 5),
                Text(title, style: const TextStyle(color: Colors.white54, fontSize: 11)),
              ],
            ),
            const SizedBox(height: 4),
            Expanded(child: content),
          ],
        ),
      ),
    );
  }

  // ---- 变向信号间隔 ----
  Widget _buildBeatRange() {
    return Column(
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        _miniSlider('最小拍数', _minBeats, 2, 16, (v) {
          setState(() {
            _minBeats = v;
            if (_maxBeats < v) _maxBeats = v;
          });
        }),
        const SizedBox(height: 6),
        _miniSlider('最大拍数', _maxBeats, _minBeats, 32, (v) => setState(() => _maxBeats = v)),
      ],
    );
  }

  // ---- 方向 & 声音 ----
  Widget _buildDirectionSound() {
    return Column(
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceEvenly,
          children: [2, 3, 4].map((count) {
            final selected = _directionCount == count;
            return GestureDetector(
              onTap: () => setState(() => _directionCount = count),
              child: Container(
                width: 72,
                padding: const EdgeInsets.symmetric(vertical: 6),
                decoration: BoxDecoration(
                  color: selected ? const Color(0xFFE91E63) : Colors.transparent,
                  borderRadius: BorderRadius.circular(10),
                  border: Border.all(color: selected ? const Color(0xFFE91E63) : Colors.white24),
                ),
                child: Column(
                  children: [
                    Text('$count',
                        style: TextStyle(
                            fontSize: 18,
                            fontWeight: FontWeight.bold,
                            color: selected ? Colors.white : Colors.white70)),
                    Text(count == 2 ? '前/后' : count == 3 ? '前/左/右' : '四方',
                        style: TextStyle(fontSize: 9, color: selected ? Colors.white70 : Colors.white54)),
                  ],
                ),
              ),
            );
          }).toList(),
        ),
        const SizedBox(height: 8),
        Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            _soundChip(SignalSoundType.tone, '提示音'),
            const SizedBox(width: 8),
            _soundChip(SignalSoundType.voiceDirection, '方向音调'),
          ],
        ),
      ],
    );
  }

  Widget _soundChip(SignalSoundType type, String label) {
    final selected = _soundType == type;
    return GestureDetector(
      onTap: () => setState(() => _soundType = type),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 7),
        decoration: BoxDecoration(
          color: selected ? const Color(0xFFE91E63) : Colors.transparent,
          borderRadius: BorderRadius.circular(10),
          border: Border.all(color: selected ? const Color(0xFFE91E63) : Colors.white24),
        ),
        child: Text(label,
            textAlign: TextAlign.center,
            style: TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w600,
                color: selected ? Colors.white : Colors.white70)),
      ),
    );
  }

  // ---- 随机变速 ----
  Widget _buildRandomBpm() {
    return Column(
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        Row(
          children: [
            const Expanded(
                child: Text('随机变速', style: TextStyle(color: Colors.white70, fontSize: 13))),
            SizedBox(
              height: 26,
              child: Switch(
                value: _randomBpm,
                activeColor: const Color(0xFFE91E63),
                onChanged: (v) => setState(() => _randomBpm = v),
              ),
            ),
          ],
        ),
        if (_randomBpm) ...[
          const SizedBox(height: 4),
          _miniSlider('波动范围', _randomBpmPercent, 5, 30,
              (v) => setState(() => _randomBpmPercent = v),
              suffix: '%'),
        ],
      ],
    );
  }

  // ---- 训练模式 ----
  Widget _buildMode() {
    return Column(
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        Row(
          children: [
            Expanded(child: _modeChip(TrainingMode.free, '自由模式', '不限时')),
            const SizedBox(width: 4),
            Expanded(child: _modeChip(TrainingMode.timed, '定时模式', '到时结束')),
          ],
        ),
        const SizedBox(height: 4),
        Row(
          children: [
            Expanded(child: _modeChip(TrainingMode.progressive, '递增模式', 'BPM渐快')),
            const SizedBox(width: 4),
            Expanded(child: _modeChip(TrainingMode.interval, '间歇模式', '训练+休息')),
          ],
        ),
        if (_mode == TrainingMode.timed) ...[
          const SizedBox(height: 6),
          _durationSelector(),
        ],
        if (_mode == TrainingMode.interval) ...[
          const SizedBox(height: 4),
          _intervalControls(),
        ],
      ],
    );
  }

  Widget _modeChip(TrainingMode mode, String title, String subtitle) {
    final selected = _mode == mode;
    return GestureDetector(
      onTap: () => setState(() => _mode = mode),
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 7),
        decoration: BoxDecoration(
          color: selected ? const Color(0xFFE91E63) : Colors.transparent,
          borderRadius: BorderRadius.circular(10),
          border: Border.all(color: selected ? const Color(0xFFE91E63) : Colors.white24),
        ),
        child: Column(
          children: [
            Text(title,
                style: TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w600,
                    color: selected ? Colors.white : Colors.white70)),
            Text(subtitle,
                style: TextStyle(fontSize: 9, color: selected ? Colors.white60 : Colors.white38)),
          ],
        ),
      ),
    );
  }

  Widget _durationSelector() {
    return Row(
      mainAxisAlignment: MainAxisAlignment.spaceEvenly,
      children: [1, 3, 5, 10, 15, 30].map((mins) {
        final selected = _durationMinutes == mins;
        return GestureDetector(
          onTap: () => setState(() => _durationMinutes = mins),
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
            decoration: BoxDecoration(
              color: selected ? const Color(0xFFE91E63) : Colors.transparent,
              borderRadius: BorderRadius.circular(8),
              border: Border.all(color: selected ? const Color(0xFFE91E63) : Colors.white24),
            ),
            child: Text(
              mins < 10 ? '${mins}分' : '$mins',
              style: TextStyle(fontSize: 11, color: selected ? Colors.white : Colors.white70),
            ),
          ),
        );
      }).toList(),
    );
  }

  Widget _intervalControls() {
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        Row(
          children: [
            const SizedBox(
                width: 28, child: Text('训练', style: TextStyle(color: Colors.white54, fontSize: 10))),
            Expanded(child: _secondsRow(_intervalWorkSeconds, (v) => setState(() => _intervalWorkSeconds = v))),
          ],
        ),
        const SizedBox(height: 3),
        Row(
          children: [
            const SizedBox(
                width: 28, child: Text('休息', style: TextStyle(color: Colors.white54, fontSize: 10))),
            Expanded(child: _secondsRow(_intervalRestSeconds, (v) => setState(() => _intervalRestSeconds = v))),
          ],
        ),
        const SizedBox(height: 4),
        Row(
          children: [
            const SizedBox(
                width: 28, child: Text('组数', style: TextStyle(color: Colors.white54, fontSize: 10))),
            Expanded(
              child: SliderTheme(
                data: SliderThemeData(
                  trackHeight: 3,
                  thumbShape: const RoundSliderThumbShape(enabledThumbRadius: 7),
                  overlayShape: const RoundSliderOverlayShape(overlayRadius: 12),
                ),
                child: Slider(
                  value: _intervalRounds.toDouble(),
                  min: 1,
                  max: 20,
                  activeColor: const Color(0xFFE91E63),
                  onChanged: (v) => setState(() => _intervalRounds = v.round()),
                ),
              ),
            ),
            SizedBox(
              width: 34,
              child: Text('${_intervalRounds}组',
                  style: const TextStyle(color: Colors.white, fontSize: 11, fontWeight: FontWeight.w600)),
            ),
          ],
        ),
      ],
    );
  }

  Widget _secondsRow(int current, ValueChanged<int> onChanged) {
    return Row(
      children: [5, 10, 15, 20, 30, 45, 60].map((secs) {
        final selected = current == secs;
        return Expanded(
          child: GestureDetector(
            onTap: () => onChanged(secs),
            child: Container(
              padding: const EdgeInsets.symmetric(vertical: 3),
              margin: const EdgeInsets.symmetric(horizontal: 1),
              decoration: BoxDecoration(
                color: selected ? const Color(0xFFE91E63) : Colors.transparent,
                borderRadius: BorderRadius.circular(6),
                border: Border.all(color: selected ? const Color(0xFFE91E63) : Colors.white24),
              ),
              child: Text('${secs}s',
                  textAlign: TextAlign.center,
                  style: TextStyle(fontSize: 10, color: selected ? Colors.white : Colors.white70)),
            ),
          ),
        );
      }).toList(),
    );
  }

  // ---- Shared ----
  Widget _miniSlider(String label, int value, int min, int max, ValueChanged<int> onChanged,
      {String suffix = '拍'}) {
    return Row(
      children: [
        SizedBox(
            width: 52,
            child: Text(label, style: const TextStyle(color: Colors.white54, fontSize: 11))),
        Expanded(
          child: SliderTheme(
            data: SliderThemeData(
              trackHeight: 3,
              thumbShape: const RoundSliderThumbShape(enabledThumbRadius: 7),
              overlayShape: const RoundSliderOverlayShape(overlayRadius: 12),
            ),
            child: Slider(
              value: value.toDouble(),
              min: min.toDouble(),
              max: max.toDouble(),
              activeColor: const Color(0xFFE91E63),
              onChanged: (v) => onChanged(v.round()),
            ),
          ),
        ),
        SizedBox(
          width: 34,
          child: Text('$value$suffix',
              textAlign: TextAlign.right,
              style: const TextStyle(color: Colors.white, fontSize: 11, fontWeight: FontWeight.w600)),
        ),
      ],
    );
  }

  void _applyConfig(TrainingConfig cfg) {
    setState(() {
      _bpm = cfg.bpm;
      _minBeats = cfg.minBeatsToChange.clamp(2, 16);
      _maxBeats = cfg.maxBeatsToChange.clamp(_minBeats, 32);
      _directionCount = cfg.directionCount.clamp(2, 4);
      _durationMinutes = cfg.trainingDuration.inMinutes.clamp(1, 60);
      _mode = cfg.mode;
      _soundType = cfg.signalSoundType;
      _randomBpm = cfg.enableRandomBpm;
      _randomBpmPercent = cfg.randomBpmPercent.clamp(5, 30);
      _intervalWorkSeconds = cfg.intervalWorkSeconds;
      _intervalRestSeconds = cfg.intervalRestSeconds;
      _intervalRounds = cfg.intervalRounds.clamp(1, 20);
    });
  }

  void _openAiCoachSheet() {
    String sport = '拳击步法';
    String level = '进阶';
    final goalController = TextEditingController();
    bool loading = false;
    AiPlanResult? plan;

    const sports = ['拳击步法', '羽毛球', '篮球滑步', '网球', '折返冲刺', '康复步态'];
    const levels = ['新手', '进阶', '竞技'];

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: const Color(0xFF16213E),
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModalState) => Padding(
          padding: EdgeInsets.fromLTRB(
            18,
            16,
            18,
            MediaQuery.of(ctx).viewInsets.bottom + 20,
          ),
          child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Row(
                  children: [
                    Icon(Icons.auto_awesome, color: Color(0xFF00E5FF), size: 20),
                    SizedBox(width: 8),
                    Text(
                      'AI 教练定制方案',
                      style: TextStyle(color: Colors.white, fontSize: 17, fontWeight: FontWeight.bold),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                const Text('运动项目', style: TextStyle(color: Colors.white70, fontSize: 12)),
                const SizedBox(height: 6),
                Wrap(
                  spacing: 8,
                  runSpacing: 6,
                  children: sports.map((s) {
                    final selected = sport == s;
                    return ChoiceChip(
                      label: Text(s, style: TextStyle(color: selected ? Colors.white : Colors.white70, fontSize: 12)),
                      selected: selected,
                      selectedColor: const Color(0xFFE91E63),
                      backgroundColor: Colors.white10,
                      onSelected: (_) => setModalState(() => sport = s),
                    );
                  }).toList(),
                ),
                const SizedBox(height: 10),
                const Text('当前水平', style: TextStyle(color: Colors.white70, fontSize: 12)),
                const SizedBox(height: 6),
                Wrap(
                  spacing: 8,
                  children: levels.map((lv) {
                    final selected = level == lv;
                    return ChoiceChip(
                      label: Text(lv, style: TextStyle(color: selected ? Colors.white : Colors.white70, fontSize: 12)),
                      selected: selected,
                      selectedColor: const Color(0xFFE91E63),
                      backgroundColor: Colors.white10,
                      onSelected: (_) => setModalState(() => level = lv),
                    );
                  }).toList(),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: goalController,
                  style: const TextStyle(color: Colors.white, fontSize: 13),
                  decoration: InputDecoration(
                    hintText: '训练目标（可选，如：强化左右闪避反击）',
                    hintStyle: const TextStyle(color: Colors.white38, fontSize: 13),
                    filled: true,
                    fillColor: Colors.white10,
                    border: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(10),
                      borderSide: BorderSide.none,
                    ),
                    contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                  ),
                ),
                const SizedBox(height: 12),
                SizedBox(
                  width: double.infinity,
                  height: 44,
                  child: ElevatedButton(
                    onPressed: loading
                        ? null
                        : () async {
                            setModalState(() => loading = true);
                            final res = await AiService.generatePlan(
                              sport: sport,
                              level: level,
                              durationMinutes: _durationMinutes,
                              goal: goalController.text.trim(),
                            );
                            if (ctx.mounted) {
                              setModalState(() {
                                plan = res;
                                loading = false;
                              });
                            }
                          },
                    style: ElevatedButton.styleFrom(
                      backgroundColor: const Color(0xFF00E5FF),
                      foregroundColor: const Color(0xFF081A2B),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                    ),
                    child: Text(
                      loading ? 'AI 正在生成方案…' : (plan == null ? '生成 AI 训练方案' : '重新生成'),
                      style: const TextStyle(fontWeight: FontWeight.bold),
                    ),
                  ),
                ),
                if (plan != null) ...[
                  const SizedBox(height: 14),
                  Container(
                    width: double.infinity,
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: const Color(0xFF1A1A2E),
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(color: const Color(0x4400E5FF)),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Expanded(
                              child: Text(
                                plan!.title,
                                style: const TextStyle(color: Colors.white, fontSize: 15, fontWeight: FontWeight.bold),
                              ),
                            ),
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                              decoration: BoxDecoration(
                                color: const Color(0x2200E5FF),
                                borderRadius: BorderRadius.circular(10),
                              ),
                              child: Text(
                                plan!.isAi ? 'AI 定制' : '离线模板',
                                style: const TextStyle(color: Color(0xFF00E5FF), fontSize: 11),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 6),
                        Text(plan!.summary, style: const TextStyle(color: Colors.white70, fontSize: 12)),
                        const SizedBox(height: 8),
                        Text(
                          '${plan!.config.bpm} BPM · ${plan!.config.directionCount} 方向 · ${plan!.config.minBeatsToChange}-${plan!.config.maxBeatsToChange} 拍变向',
                          style: const TextStyle(color: Color(0xFF00E5FF), fontSize: 12, fontWeight: FontWeight.w600),
                        ),
                        const SizedBox(height: 10),
                        Row(
                          children: [
                            Expanded(
                              child: OutlinedButton(
                                onPressed: () {
                                  _applyConfig(plan!.config);
                                  Navigator.pop(ctx);
                                },
                                style: OutlinedButton.styleFrom(
                                  foregroundColor: Colors.white,
                                  side: const BorderSide(color: Colors.white24),
                                ),
                                child: const Text('载入参数'),
                              ),
                            ),
                            const SizedBox(width: 10),
                            Expanded(
                              child: ElevatedButton(
                                onPressed: () {
                                  final cfg = plan!.config;
                                  _applyConfig(cfg);
                                  Navigator.pop(ctx);
                                  Navigator.push(
                                    context,
                                    MaterialPageRoute(builder: (_) => TrainingScreen(config: cfg)),
                                  );
                                },
                                style: ElevatedButton.styleFrom(
                                  backgroundColor: const Color(0xFFE91E63),
                                  foregroundColor: Colors.white,
                                ),
                                child: const Text('一键开练'),
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }

  void _startTraining() {
    final config = TrainingConfig(
      bpm: _bpm,
      minBeatsToChange: _minBeats,
      maxBeatsToChange: _maxBeats,
      directionCount: _directionCount,
      trainingDuration: Duration(minutes: _durationMinutes),
      mode: _mode,
      signalSoundType: _soundType,
      enableRandomBpm: _randomBpm,
      randomBpmPercent: _randomBpmPercent,
      intervalWorkSeconds: _intervalWorkSeconds,
      intervalRestSeconds: _intervalRestSeconds,
      intervalRounds: _intervalRounds,
    );
    Navigator.push(
      context,
      MaterialPageRoute(builder: (_) => TrainingScreen(config: config)),
    );
  }
}
