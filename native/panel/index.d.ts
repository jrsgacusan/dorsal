export type PanelInfo = {
  preventsActivation: boolean | null;
  className: string;
  nonactivatingMask: boolean;
  isKey: boolean;
  level: number;
  collectionBehavior: number;
  appActive: boolean;
};

export function makeNonActivating(handle: Buffer): boolean;
export function makeKey(handle: Buffer): boolean;
export function info(handle: Buffer): PanelInfo | null;
