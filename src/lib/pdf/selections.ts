// The selection fields every PDF / Word renderer reads (identity, home details, client notes, follow-ups). Moved out of
// buyerPdfGenerator.ts (which re-exports it) so the pure PDF model has no dependency on a renderer module.
import { type AreaUpgradeSelection, type BacksplashGroutSelection } from '@/lib/upgradeCostData';
import { parseCustomPricing, type CustomPricing } from '@/lib/customPricing';

export interface BuyerSelections {
  unitNumber: string;
  firstName: string;
  lastName: string;
  phoneNumber: string;
  email: string;
  estimatedPossessionDate: string;
  hasStairs: boolean;
  lvpColour: string;
  spcTileColour: string;
  backsplashOrientation: string;
  stairCarpetColour: string;
  stairLvpUpgradeSelected?: boolean;
  stairPremiumCarpetSelected?: boolean;
  bedroomFlooringChoice: 'carpet' | 'lvp' | '';
  bedroomCarpetColour: string;
  bedroomLvpColour: string;
  bedroomLvpSameAsMain: boolean;
  additionalWindowsQty: number;
  patioDoorsQty: number;
  automatedWindowsQty: number;
  windowComments: string;
  lvpComments?: string;
  spcTileComments?: string;
  salesComments?: string;
  upgradeComments?: string;
  upgradeInterestsNotes?: string;
  areaUpgrades: AreaUpgradeSelection[];
  upgradeFloorSelection: '1' | '2' | null;
  backsplashGrout: BacksplashGroutSelection;
  bathroomTileSelected: boolean;
  bathroomTileEnsuiteSelected?: boolean;
  bathroomTileGuestSelected?: boolean;
  heatedFloorBathrooms: number;
  customTiledShower?: boolean;
  customPricing?: CustomPricing | null;
  stairUpgradeType?: 'standard' | 'lvp' | 'premium_lvp' | string;
  premiumCarpetBedroom?: boolean;
  premiumUnderpadBedroom?: boolean;
  premiumUnderpadStairs?: boolean;
  hardwoodUpgradeSelected?: boolean;
  documentCount?: number;
  documentUploads?: unknown[];
  upgradeInterests: Record<string, boolean>;
}

/**
 * Home details the line tables do not carry (selection-row identity fields), shared by the PDF and the Word export.
 * Colours and products are in the lines; prices never appear here.
 */
export function buildHomeDetailRows(selections: BuyerSelections): string[][] {
  const rows: string[][] = [['Phone', selections.phoneNumber || 'Not provided']];
  if (selections.upgradeFloorSelection) rows.push(['Upgrade Floor', `Floor ${selections.upgradeFloorSelection}`]);
  if (selections.hardwoodUpgradeSelected) rows.push(['Hardwood Upgrade', 'Interested']);
  const docCount = selections.documentCount ?? (Array.isArray(selections.documentUploads) ? selections.documentUploads.length : 0);
  if (docCount > 0) rows.push(['Documents Uploaded', `${docCount} file${docCount > 1 ? 's' : ''} on record`]);
  return rows;
}

/** Open questions the buyer may see (custom_pricing follow-ups marked client-visible and not done). */
export function buyerOpenQuestions(selections: BuyerSelections): string[] {
  return (parseCustomPricing(selections.customPricing).followUps || [])
    .filter(f => f.clientVisible && !f.done && f.text?.trim()).map(f => f.text.trim());
}
