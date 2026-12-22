import type { ProductionDomain } from '@prisma/client';

export interface SpeciesSeed {
  code: string;
  name: string;
  aliases: string[];
  domain: ProductionDomain;
  isGeneric?: boolean;
}

/**
 * Canonical species catalog seed shared by the application fallback catalog
 * and the Prisma master-data seed so both cannot drift apart.
 */
export const SPECIES_SEED: SpeciesSeed[] = [
  {
    code: 'CROP_CABBAGE_SWEET',
    name: 'Cải ngọt',
    aliases: ['cải ngọt'],
    domain: 'CROP',
  },
  {
    // Loài riêng (Brassica juncea), không phải tên gọi khác của cải ngọt.
    code: 'CROP_MUSTARD_GREEN',
    name: 'Cải xanh',
    aliases: ['cải xanh', 'cải bẹ xanh', 'cải canh'],
    domain: 'CROP',
  },
  {
    code: 'CROP_TOMATO',
    name: 'Cà chua',
    aliases: ['cà chua', 'cà chua bi'],
    domain: 'CROP',
  },
  {
    code: 'CROP_WATER_SPINACH',
    name: 'Rau muống',
    aliases: ['rau muống', 'rau muống nước'],
    domain: 'CROP',
  },
  {
    code: 'CROP_CUCUMBER',
    name: 'Dưa leo',
    aliases: ['dưa leo', 'dưa chuột'],
    domain: 'CROP',
  },
  {
    code: 'CROP_CHILI',
    name: 'Ớt',
    aliases: ['ớt', 'ớt cay'],
    domain: 'CROP',
  },
  {
    code: 'CROP_GENERIC_LEAFY',
    name: 'Rau cải',
    aliases: ['rau cải', 'rau xanh'],
    domain: 'CROP',
    isGeneric: true,
  },
  {
    code: 'LIVESTOCK_CHICKEN',
    name: 'Gà',
    aliases: ['gà nhà', 'gà thịt', 'gà đẻ', 'con gà'],
    domain: 'LIVESTOCK',
  },
  {
    code: 'LIVESTOCK_DUCK',
    name: 'Vịt',
    aliases: ['vịt nhà', 'vịt đẻ', 'vịt thịt'],
    domain: 'LIVESTOCK',
  },
  {
    code: 'LIVESTOCK_PIG',
    name: 'Lợn',
    aliases: ['lợn nhà', 'heo', 'con heo'],
    domain: 'LIVESTOCK',
  },
  {
    code: 'LIVESTOCK_CATTLE',
    name: 'Bò',
    aliases: ['bò sữa', 'bò thịt', 'con bò'],
    domain: 'LIVESTOCK',
  },
  {
    code: 'AQUA_TILAPIA',
    name: 'Cá rô phi',
    aliases: ['cá rô phi', 'rô phi'],
    domain: 'AQUA',
  },
  {
    code: 'AQUA_CARP',
    name: 'Cá chép',
    aliases: ['cá chép', 'chép'],
    domain: 'AQUA',
  },
  {
    code: 'AQUA_SHRIMP',
    name: 'Tôm sú',
    aliases: ['tôm sú', 'tôm thẻ'],
    domain: 'AQUA',
  },
];
