import type { ComponentType } from 'react';
import type { SvgProps } from 'react-native-svg';

import CloudDownloadIcon from '../../assets/icons/profile/cloud-download.svg';
import CloudUploadIcon from '../../assets/icons/profile/cloud-upload.svg';
import ColorPaletteIcon from '../../assets/icons/profile/color-palette.svg';
import CurrencyExchangeIcon from '../../assets/icons/profile/currency-exchange.svg';
import EthereumIcon from '../../assets/icons/profile/ethereum.svg';
import ExitAltIcon from '../../assets/icons/profile/exit-alt.svg';
import IncognitoIcon from '../../assets/icons/profile/incognito.svg';
import NewMoonIcon from '../../assets/icons/profile/new-moon.svg';
import ShieldIcon from '../../assets/icons/profile/shield.svg';
import SunIcon from '../../assets/icons/profile/sun.svg';
import TranslateIcon from '../../assets/icons/profile/translate.svg';
import UserIcon from '../../assets/icons/profile/user.svg';

export type ProfileIconName =
  | 'cloud-download'
  | 'cloud-upload'
  | 'color-palette'
  | 'currency-exchange'
  | 'ethereum'
  | 'exit-alt'
  | 'incognito'
  | 'new-moon'
  | 'shield'
  | 'sun'
  | 'translate'
  | 'user';

export const profileIcons: Record<ProfileIconName, ComponentType<SvgProps>> = {
  'cloud-download': CloudDownloadIcon,
  'cloud-upload': CloudUploadIcon,
  'color-palette': ColorPaletteIcon,
  'currency-exchange': CurrencyExchangeIcon,
  ethereum: EthereumIcon,
  'exit-alt': ExitAltIcon,
  incognito: IncognitoIcon,
  'new-moon': NewMoonIcon,
  shield: ShieldIcon,
  sun: SunIcon,
  translate: TranslateIcon,
  user: UserIcon,
};

export const FILL_ONLY_PROFILE_ICONS = new Set<ProfileIconName>(['incognito']);

