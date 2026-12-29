import { Component, PropsWithChildren } from 'react';
import Taro from '@tarojs/taro';
import './app.scss';

const CLOUDBASE_ENV = 'cloudbase-3gn9j70y1441914c';

class App extends Component<PropsWithChildren> {
  componentDidMount() {
    if (typeof Taro.cloud !== 'undefined' && typeof Taro.cloud.init === 'function') {
      try {
        Taro.cloud.init({
          env: CLOUDBASE_ENV,
          traceUser: true,
        });
      } catch {
        /* CloudBase init optional; offline fallback handles AI gracefully */
      }
    }
  }

  componentDidShow() {}

  componentDidHide() {}

  render() {
    return this.props.children;
  }
}

export default App;
