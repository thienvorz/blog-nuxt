import { theme } from 'ant-design-vue'

// The Ant Design tokens our own components use, as CSS custom properties.
// Bind the result to a component's root element (:style="themeVars") and use
// var(--token-…) in its CSS. Tokens come from <a-config-provider> (utils/theme.ts),
// so they are the same on the server and the client (no hydration mismatch).
export function useThemeVars() {
  const { token } = theme.useToken()
  return computed(() => {
    const t = token.value
    return {
      '--token-color-primary': t.colorPrimary,
      '--token-color-primary-hover': t.colorPrimaryHover,
      '--token-color-text': t.colorText,
      '--token-color-text-secondary': t.colorTextSecondary,
      '--token-color-text-tertiary': t.colorTextTertiary,
      '--token-color-bg-container': t.colorBgContainer,
      '--token-color-fill': t.colorFillTertiary,
      '--token-color-border': t.colorBorderSecondary,
      '--token-color-liked': t['pink-6'],
      '--token-color-mark': t['gold-3'],
      '--token-radius': `${t.borderRadius}px`,
      '--token-radius-sm': `${t.borderRadiusSM}px`,
      '--token-radius-lg': `${t.borderRadiusLG}px`,
      '--token-shadow': t.boxShadowTertiary,
      '--token-shadow-hover': t.boxShadowSecondary,
      '--token-padding': `${t.padding}px`,
      '--token-padding-lg': `${t.paddingLG}px`,
      '--token-margin': `${t.margin}px`,
      '--token-margin-sm': `${t.marginSM}px`,
      '--token-margin-xs': `${t.marginXS}px`,
      '--token-margin-xxs': `${t.marginXXS}px`,
      '--token-font-size-sm': `${t.fontSizeSM}px`,
      '--token-font-size-title': `${t.fontSizeHeading4}px`,
      '--token-font-weight-strong': t.fontWeightStrong,
      '--token-motion-duration': t.motionDurationMid,
      '--token-motion-ease': t.motionEaseInOut,
      '--token-focus-width': `${t.controlOutlineWidth}px`,
    }
  })
}
