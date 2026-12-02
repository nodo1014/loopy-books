/**
 * iOS App Design Guidelines — Typography Tokens
 * SF Pro / Native iOS System Font Hierarchy
 * Reference: DOCS/UI/Design_guideline.md
 */

import { TextStyle } from 'react-native';

export const typography = {
  // 34pt Large Title
  largeTitle: {
    fontSize: 34,
    lineHeight: 41,
    fontWeight: '700',
    letterSpacing: -0.4,
  } as const satisfies TextStyle,

  // 28pt Title 1
  title1: {
    fontSize: 28,
    lineHeight: 34,
    fontWeight: '700',
    letterSpacing: -0.3,
  } as const satisfies TextStyle,

  // 22pt Title 2
  title2: {
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '700',
    letterSpacing: -0.26,
  } as const satisfies TextStyle,

  // 20pt Title 3
  title3: {
    fontSize: 20,
    lineHeight: 25,
    fontWeight: '600',
    letterSpacing: -0.24,
  } as const satisfies TextStyle,

  // 17pt Headline (SemiBold)
  headline: {
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '600',
    letterSpacing: -0.2,
  } as const satisfies TextStyle,

  // 17pt Headline Bold
  headlineBold: {
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '700',
    letterSpacing: -0.2,
  } as const satisfies TextStyle,

  // 17pt Body (Regular)
  body: {
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '400',
    letterSpacing: -0.2,
  } as const satisfies TextStyle,

  // 16pt Callout (Regular)
  callout: {
    fontSize: 16,
    lineHeight: 21,
    fontWeight: '400',
    letterSpacing: -0.16,
  } as const satisfies TextStyle,

  // 16pt Callout SemiBold (Navigation Buttons, Subheaders)
  calloutSemibold: {
    fontSize: 16,
    lineHeight: 21,
    fontWeight: '600',
    letterSpacing: -0.16,
  } as const satisfies TextStyle,

  // 15pt Subheadline (Regular)
  subheadline: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '400',
    letterSpacing: -0.14,
  } as const satisfies TextStyle,

  // 15pt Subheadline SemiBold (List item titles, Button labels)
  subheadlineSemibold: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '600',
    letterSpacing: -0.14,
  } as const satisfies TextStyle,

  // 15pt Subheadline Bold (Primary action buttons)
  subheadlineBold: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '700',
    letterSpacing: -0.14,
  } as const satisfies TextStyle,

  // 13pt Footnote (Regular)
  footnote: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '400',
    letterSpacing: -0.08,
  } as const satisfies TextStyle,

  // 13pt Footnote Medium
  footnoteMedium: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
    letterSpacing: -0.08,
  } as const satisfies TextStyle,

  // 13pt Footnote SemiBold (Spec labels, Secondary headers)
  footnoteSemibold: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
    letterSpacing: -0.08,
  } as const satisfies TextStyle,

  // 12pt Caption 1 (Secondary info, translations)
  caption1: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '400',
    letterSpacing: 0,
  } as const satisfies TextStyle,

  // 12pt Caption 1 Medium (Filter chips, tags)
  caption1Medium: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
    letterSpacing: 0,
  } as const satisfies TextStyle,

  // 12pt Caption 1 SemiBold
  caption1Semibold: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '600',
    letterSpacing: 0,
  } as const satisfies TextStyle,

  // 11pt Caption 2 (Small badges, time labels)
  caption2: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '400',
    letterSpacing: 0.06,
  } as const satisfies TextStyle,

  // 11pt Caption 2 SemiBold (Badges, tabular chips)
  caption2Semibold: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '600',
    letterSpacing: 0.06,
  } as const satisfies TextStyle,

  // 10pt Micro Badge (Capsule tags)
  badge: {
    fontSize: 10,
    lineHeight: 13,
    fontWeight: '700',
    letterSpacing: 0.5,
  } as const satisfies TextStyle,
};

export const radiusTokens = {
  xs: 6,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  card: 28, // iOS App Design Guideline specifies Card radius: 28pt
  pill: 9999,
};
