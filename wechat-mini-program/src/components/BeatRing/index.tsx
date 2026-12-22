import { View, Text } from '@tarojs/components';
import { useEffect, useState } from 'react';
import './index.scss';

interface BeatRingProps {
  beatNumber: number;
  beatsPerBar: number;
  pulse: boolean;
  currentBpm: number;
  rest?: boolean;
  dimmed?: boolean;
}

export default function BeatRing({
  beatNumber,
  beatsPerBar,
  pulse,
  currentBpm,
  rest = false,
  dimmed = false,
}: BeatRingProps) {
  const [animating, setAnimating] = useState(false);

  useEffect(() => {
    if (!pulse) {
      setAnimating(false);
      return;
    }
    setAnimating(false);
    // Re-trigger the CSS animation even when two beats arrive back to back
    const raf = setTimeout(() => setAnimating(true), 0);
    const timer = setTimeout(() => setAnimating(false), 160);
    return () => {
      clearTimeout(raf);
      clearTimeout(timer);
    };
  }, [beatNumber, pulse]);

  const dots = Array.from({ length: beatsPerBar }, (_, i) => {
    const currentIndex = beatNumber > 0 ? (beatNumber - 1) % beatsPerBar : -1;
    const active = i <= currentIndex;
    return (
      <View
        key={i}
        className={`beat-dot ${i === currentIndex ? 'beat-dot--current' : ''} ${active ? 'beat-dot--active' : ''}`}
      />
    );
  });

  const ringClass = [
    'beat-ring',
    rest ? 'beat-ring--rest' : '',
    animating ? 'beat-ring--pulse' : '',
    dimmed ? 'beat-ring--dimmed' : '',
  ].filter(Boolean).join(' ');

  return (
    <View className='beat-ring-container'>
      <View className={ringClass}>
        <View className='beat-ring-inner'>
          <Text className='beat-ring-bpm'>{currentBpm}</Text>
          <Text className='beat-ring-label'>BPM</Text>
        </View>
      </View>
      <View className={`beat-dots-row ${rest ? 'beat-dots-row--rest' : ''}`}>{dots}</View>
    </View>
  );
}
