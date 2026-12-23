import React from 'react';
import type { Theme } from '@/theme';
import { StepSlider, type StepItem } from '../StepSlider';
import {
  type EpisodeCheckIntervalMinutes,
  type UpdateCheckIntervalMinutes,
} from '@/services/notifications/types';

export const EPISODE_INTERVAL_STEPS: StepItem<EpisodeCheckIntervalMinutes>[] = [
  {
    label: '15M',
    value: 15,
    description:
      'CONTROLLO OGNI 15 MINUTI (INTERVALLO MINIMO ANDROID). PUÒ AUMENTARE IL CONSUMO DI BATTERIA.',
  },
  {
    label: '30M',
    value: 30,
    description: 'CONTROLLO OGNI 30 MINUTI. OTTIMO PER SEGUIRE LE USCITE QUASI IN TEMPO REALE.',
  },
  {
    label: '1H',
    value: 60,
    description:
      'CONTROLLO OGNI ORA (PREDEFINITO). BILANCIAMENTO OTTIMALE TRA TEMPESTIVITÀ E BATTERIA.',
  },
  {
    label: '3H',
    value: 180,
    description: 'CONTROLLO OGNI 3 ORE. BASSO IMPATTO SULLA BATTERIA.',
  },
  {
    label: '6H',
    value: 360,
    description: 'CONTROLLO OGNI 6 ORE. CONSUMO MINIMO, IDEALE PER SERIE SETTIMANALI.',
  },
  {
    label: '12H',
    value: 720,
    description: 'CONTROLLO OGNI 12 ORE (DUE VOLTE AL GIORNO).',
  },
  {
    label: '24H',
    value: 1440,
    description: 'CONTROLLO UNA VOLTA AL GIORNO.',
  },
];

export const UPDATE_INTERVAL_STEPS: StepItem<UpdateCheckIntervalMinutes>[] = [
  {
    label: '1H',
    value: 60,
    description: 'CONTROLLO AGGIORNAMENTI APP OGNI ORA.',
  },
  {
    label: '6H',
    value: 360,
    description: 'CONTROLLO AGGIORNAMENTI APP OGNI 6 ORE.',
  },
  {
    label: '12H',
    value: 720,
    description: 'CONTROLLO AGGIORNAMENTI APP OGNI 12 ORE (PREDEFINITO).',
  },
  {
    label: '24H',
    value: 1440,
    description: 'CONTROLLO AGGIORNAMENTI APP UNA VOLTA AL GIORNO.',
  },
  {
    label: '3GG',
    value: 4320,
    description: 'CONTROLLO AGGIORNAMENTI APP OGNI 3 GIORNI.',
  },
  {
    label: '7GG',
    value: 10080,
    description: 'CONTROLLO AGGIORNAMENTI APP UNA VOLTA A SETTIMANA.',
  },
];

export interface EpisodeIntervalSliderProps {
  value: EpisodeCheckIntervalMinutes;
  onChange: (newValue: EpisodeCheckIntervalMinutes) => void;
  theme: Theme;
  disabled?: boolean;
}

export const EpisodeIntervalSlider = React.memo<EpisodeIntervalSliderProps>(
  function EpisodeIntervalSlider({ value, onChange, theme, disabled = false }) {
    return (
      <StepSlider<EpisodeCheckIntervalMinutes>
        steps={EPISODE_INTERVAL_STEPS}
        value={value}
        onChange={onChange}
        theme={theme}
        disabled={disabled}
        disabledDescription="ATTIVA LE NOTIFICHE NUOVI EPISODI PER MODIFICARE L'INTERVALLO DI CONTROLLO."
        accessibilityLabelPrefix="INTERVALLO CONTROLLO EPISODI"
        compactLabels={true}
      />
    );
  }
);

export interface UpdateIntervalSliderProps {
  value: UpdateCheckIntervalMinutes;
  onChange: (newValue: UpdateCheckIntervalMinutes) => void;
  theme: Theme;
  disabled?: boolean;
}

export const UpdateIntervalSlider = React.memo<UpdateIntervalSliderProps>(
  function UpdateIntervalSlider({ value, onChange, theme, disabled = false }) {
    return (
      <StepSlider<UpdateCheckIntervalMinutes>
        steps={UPDATE_INTERVAL_STEPS}
        value={value}
        onChange={onChange}
        theme={theme}
        disabled={disabled}
        disabledDescription="ATTIVA LE NOTIFICHE AGGIORNAMENTI PER MODIFICARE L'INTERVALLO DI CONTROLLO."
        accessibilityLabelPrefix="INTERVALLO CONTROLLO AGGIORNAMENTI"
        compactLabels={true}
      />
    );
  }
);
