export const theme = {
  colors: {
    // --- light base ---
    background: '#F7F7F9',
    surface: '#FFFFFF',
    elevated: '#FFFFFF',
    elevatedHigh: '#F2F2F5',

    // --- brand orange ---
    orange: '#FF7A1A',
    orangeDark: '#D95E00',      // readable on light
    orangeSoft: '#FFF1E6',
    orangeTint: '#FFF8F2',

    // --- text ---
    text: '#141416',
    secondary: '#5C5C66',
    muted: '#9A9AA5',
    textDim: '#B8B8C0',

    // --- lines ---
    border: '#E8E8EE',
    hairline: '#F0F0F4',

    // --- semantic ---
    green: '#12A150',
    greenLight: '#E7F7EE',
    danger: '#E5484D',
    star: '#F5A623',
    discount: '#E5484D',
    price: '#D95E00',

    // --- media / cards ---
    card: '#FFFFFF',
    imageBg: '#F2F2F5',
    white: '#FFFFFF',
    overlay: 'rgba(0,0,0,0.55)',
    tabBar: '#FFFFFF',
    topStrip: '#FF7A1A',
    cream: '#FFF8F2',
  },
  spacing: { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 28, xxxl: 36 },
  radius: { sm: 8, md: 12, lg: 16, xl: 20, pill: 30, circle: 999 },
  layout: { screenPadding: 16, cardGap: 12, cardImageRatio: 1, searchBarHeight: 48 },
  shadow: {
    card: {
      shadowColor: '#000',
      shadowOpacity: 0.06,
      shadowRadius: 10,
      shadowOffset: { width: 0, height: 4 },
      elevation: 2,
    },
    sticky: {
      shadowColor: '#000',
      shadowOpacity: 0.1,
      shadowRadius: 14,
      shadowOffset: { width: 0, height: 6 },
      elevation: 5,
    },
  },
};

export type AppTheme = typeof theme;