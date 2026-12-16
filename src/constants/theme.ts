export const theme = {
  colors: {
    // --- dark SnapTube base ---
    background: '#0E0E10',        // app background (deep charcoal)
    surface: '#18181B',           // cards / inputs
    elevated: '#202024',          // elevated cards / sheets
    elevatedHigh: '#2A2A30',      // highest elevation (menus, hover)

    // --- brand orange (preserved + tuned for dark) ---
    orange: '#FF7A1A',            // SnapTube-style accent
    orangeDark: '#FF9A4D',        // lighter on dark for readable text
    orangeSoft: '#3A2415',        // soft orange fill (dark)
    orangeTint: '#241710',        // very light orange panel (dark)

    // --- text ---
    text: '#FFFFFF',              // primary text
    secondary: '#B5B5BE',         // secondary text
    muted: '#7C7C87',             // muted text
    textDim: '#5A5A63',           // dim labels

    // --- lines / dividers ---
    border: '#2A2A30',
    hairline: '#1F1F24',

    // --- semantic ---
    green: '#3DD68C',
    greenLight: '#12321F',
    danger: '#FF5A4E',
    star: '#F5A623',
    discount: '#FF5A4E',
    price: '#FF9A4D',

    // --- media / cards ---
    card: '#18181B',              // product card surface (white replaced by dark card)
    imageBg: '#111114',           // media container bg (Kilimall-style pure area)
    white: '#FFFFFF',
    overlay: 'rgba(0,0,0,0.55)',
    tabBar: '#121214',
    topStrip: '#FF7A1A',

    // --- legacy keys kept for compatibility ---
    cream: '#241710',
  },
  spacing: {
    xs: 4,
    sm: 8,
    md: 12,
    lg: 16,
    xl: 20,
    xxl: 28,
    xxxl: 36,
  },
  radius: {
    sm: 0,
    md: 0,
    lg: 0,
    xl: 0,
    pill: 30,     // keep pills/chips rounded
    circle: 999,
  },
  layout: {
    screenPadding: 16,
    cardGap: 12,
    cardImageRatio: 1,
    searchBarHeight: 48,
  },
  shadow: {
    card: {
      shadowColor: '#000',
      shadowOpacity: 0.35,
      shadowRadius: 10,
      shadowOffset: { width: 0, height: 4 },
      elevation: 3,
    },
    sticky: {
      shadowColor: '#000',
      shadowOpacity: 0.5,
      shadowRadius: 14,
      shadowOffset: { width: 0, height: 6 },
      elevation: 6,
    },
  },
};

export type AppTheme = typeof theme;