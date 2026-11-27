import type { ThemeConfig } from 'ant-design-vue/es/config-provider/context'

// The app's Ant Design theme: the one place for colors, radius and spacing.
// <a-config-provider :theme="appTheme"> in app.vue and error.vue applies it
// to every Ant Design component; our own components read the derived tokens
// through useThemeVars() as CSS custom properties.
//
// The seeds are Ant Design's defaults, written out so they can be changed
// here (everything else is derived from them).
export const appTheme: ThemeConfig = {
  token: {
    colorPrimary: '#1677ff',
    borderRadius: 6,
    fontSize: 14,
    sizeUnit: 4,
    sizeStep: 4,
  },
}
