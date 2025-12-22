import { registerWebModule, NativeModule } from 'expo';

/**
 * @typedef {Object} ChangeEventPayload
 * @property {string} value
 */

/**
 * @typedef {Object} MyModuleEvents
 * @property {(params: ChangeEventPayload) => void} onChange
 */

class MyModule extends NativeModule {
  PI = Math.PI;

  /**
   * @param {string} value
   * @returns {Promise<void>}
   */
  async setValueAsync(value) {
    this.emit('onChange', { value });
  }

  hello() {
    return 'Hello world! 👋';
  }
};

export default registerWebModule(MyModule, 'MyModule');