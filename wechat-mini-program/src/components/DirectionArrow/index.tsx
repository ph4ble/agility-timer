import { View, Text } from '@tarojs/components';
import { Direction } from '../../models/config';
import './index.scss';

interface DirectionArrowProps {
  direction: Direction;
}

const DIR_ICONS: Record<Direction, string> = {
  [Direction.forward]: '↑',
  [Direction.backward]: '↓',
  [Direction.left]: '←',
  [Direction.right]: '→',
};

const DIR_WORDS: Record<Direction, string> = {
  [Direction.forward]: '前进',
  [Direction.backward]: '后退',
  [Direction.left]: '向左',
  [Direction.right]: '向右',
};

export default function DirectionArrow({ direction }: DirectionArrowProps) {
  return (
    <View className='direction-overlay'>
      <View className={`direction-arrow-container direction-arrow--${direction}`}>
        <Text className='direction-arrow-icon'>{DIR_ICONS[direction]}</Text>
        <Text className='direction-arrow-word'>{DIR_WORDS[direction]}</Text>
      </View>
    </View>
  );
}
