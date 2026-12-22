import { View, Text, Slider } from '@tarojs/components';
import './index.scss';

interface BpmControlProps {
  bpm: number;
  onBpmChange: (bpm: number) => void;
}

export const MIN_BPM = 40;
export const MAX_BPM = 500;

export default function BpmControl({ bpm, onBpmChange }: BpmControlProps) {
  const changeBpm = (delta: number) => {
    const next = Math.max(MIN_BPM, Math.min(MAX_BPM, bpm + delta));
    onBpmChange(next);
  };

  return (
    <View className='bpm-control'>
      <Text className='bpm-label'>BPM</Text>
      <View className='bpm-value-row'>
        <View className='bpm-btn' onClick={() => changeBpm(-10)}>
          <Text className='bpm-btn-text'>-10</Text>
        </View>
        <View className='bpm-btn' onClick={() => changeBpm(-1)}>
          <Text className='bpm-btn-text'>-1</Text>
        </View>
        <Text className='bpm-value'>{bpm}</Text>
        <View className='bpm-btn' onClick={() => changeBpm(1)}>
          <Text className='bpm-btn-text'>+1</Text>
        </View>
        <View className='bpm-btn' onClick={() => changeBpm(10)}>
          <Text className='bpm-btn-text'>+10</Text>
        </View>
      </View>
      <View className='bpm-slider-row'>
        <Text className='bpm-range'>{MIN_BPM}</Text>
        <Slider
          className='bpm-slider'
          value={bpm}
          min={MIN_BPM}
          max={MAX_BPM}
          step={1}
          activeColor='#E91E63'
          backgroundColor='rgba(255,255,255,0.18)'
          blockColor='#E91E63'
          blockSize={22}
          onChanging={(e) => onBpmChange(e.detail.value)}
          onChange={(e) => onBpmChange(e.detail.value)}
        />
        <Text className='bpm-range'>{MAX_BPM}</Text>
      </View>
    </View>
  );
}
