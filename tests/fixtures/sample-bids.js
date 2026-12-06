'use strict';

const NEW_BUILD_HOMEOWNER = [
  'New build, ground-up to turnkey',
  'Framing labor and lumber $48,000',
  'Slab on grade $18,000',
  'Plumbing $24,000',
  'Electrical $18,000',
  'HVAC $14,000',
  'Paint $11,000',
  'Roof trusses $9,400',
  'Total $142,400',
].join('\n');

const FRAMING_SUB = [
  'Room addition framing',
  'Framing labor and lumber $18,500',
  'Slab on grade $6,200',
  'Roof trusses $4,100',
  'Total $28,800',
].join('\n');

const SHORTHAND_ROOFER = [
  'Roof replacement, 28 squares',
  '28 sq @ $200/sq $5,700',
  'I&W at eaves $380',
  'Tear out old roof $1,800',
  'Total $7,880',
].join('\n');

const KITCHEN_A = [
  'Kitchen remodel',
  'Shaker maple cabinets, boxes $6,400',
  'Demo $800',
  'Total $7,200',
].join('\n');

const KITCHEN_B = [
  'Kitchen remodel',
  'Cabinets supply and install $7,000',
  'Tear out and haul off $950',
  'Tile backsplash $600',
  'Total $8,550',
].join('\n');

module.exports = {
  NEW_BUILD_HOMEOWNER,
  FRAMING_SUB,
  SHORTHAND_ROOFER,
  KITCHEN_A,
  KITCHEN_B,
};
