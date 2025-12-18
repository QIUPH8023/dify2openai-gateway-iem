import js from '@eslint/js'
import globals from 'globals'
import { defineConfig } from 'eslint/config'
import eslintPluginPrettierRecommended from 'eslint-plugin-prettier/recommended'

export default defineConfig(
  // 忽略的文件
  {
    ignores: ['node_modules', 'dist', 'public'],
  },

  js.configs.recommended,

  {
    languageOptions: { globals: globals.node },
  },

  {
    files: ['**/*.{js,mjs,cjs}'],
    plugins: { js },
  },

  /**
   * prettier 配置
   * 会合并根目录下的prettier.config.js 文件
   * @see https://prettier.io/docs/en/options
   */
  eslintPluginPrettierRecommended,
)
