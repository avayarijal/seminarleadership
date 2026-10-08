import { useState } from 'react';
import { Column } from './Chrome';
import { SETUP } from '../copy';
import { REHEARSAL, SEMINAR, type RoundPreset } from '../lib/presets';
import { ROUND_1_SCENARIO_IDS, ROUND_2_SCENARIO_ID } from '../lib/scenarios';
import type { CreateSessionInput } from '../lib/api';

/**
 * /console with no session in the URL — the screen that makes one.
 *
 * Until this existed the only way to create a session was a curl from a terminal, which
 * on delivery day means a shell prompt on a projector in front of a class. Four fields
 * and a button is the whole of it.
 *
 * There is deliberately no scenario control. The round-1 pool is sent as data and each
 * group picks its own memo from it on /join (§11, D29) — the choice belongs to the group
 * that has to defend it, not to the four people at the front.
 *
 * The two presets fill the fields; the fields are what gets sent. Nothing on this screen
 * is a fallback applied at submit — an empty or nonsensical field refuses rather than
 * quietly becoming 480.
 */
const apply = (preset: RoundPreset): Record<Field, string> => ({
  round1Seconds: String(preset.round1Seconds),
  round2Seconds: String(preset.round2Seconds),
  round1CoachBudget: String(preset.round1CoachBudget),
  round2CoachBudget: String(preset.round2CoachBudget),
});

type Field = 'round1Seconds' | 'round2Seconds' | 'round1CoachBudget' | 'round2CoachBudget';

const FIELDS: Array<{ key: Field; label: string; id: string }> = [
  { key: 'round1Seconds', label: SETUP.round1Label, id: 'vd-setup-r1' },
  { key: 'round2Seconds', label: SETUP.round2Label, id: 'vd-setup-r2' },
  { key: 'round1CoachBudget', label: SETUP.round1CoachLabel, id: 'vd-setup-c1' },
  { key: 'round2CoachBudget', label: SETUP.round2CoachLabel, id: 'vd-setup-c2' },
];

const positiveInteger = (raw: string): number | null => {
  const parsed = Number(raw.trim());
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
};

export const Setup = ({
  busy,
  error,
  onCreate,
}: {
  busy: boolean;
  error: string | null;
  onCreate: (input: CreateSessionInput) => void;
}) => {
  // The form opens on the seminar preset, which is applying a preset rather than
  // holding a default: every value on screen is one a presenter can see and change.
  const [values, setValues] = useState<Record<Field, string>>(() => apply(SEMINAR));
  const [invalid, setInvalid] = useState(false);

  const submit = (): void => {
    const parsed = FIELDS.map((field) => positiveInteger(values[field.key]));
    if (parsed.some((value) => value === null)) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    onCreate({
      round1Seconds: parsed[0] as number,
      round2Seconds: parsed[1] as number,
      round1CoachBudget: parsed[2] as number,
      round2CoachBudget: parsed[3] as number,
      round1ScenarioIds: [...ROUND_1_SCENARIO_IDS],
      round2ScenarioId: ROUND_2_SCENARIO_ID,
    });
  };

  return (
    <Column>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
        <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '30px', margin: 0 }}>{SETUP.heading}</h2>
        <p style={{ margin: 0, opacity: 0.72, maxWidth: '58ch' }}>{SETUP.subheading}</p>
      </div>

      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)', maxWidth: '480px' }}>
        <div style={{ display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap', alignItems: 'center' }}>
          <span style={{ fontSize: '12.5px', opacity: 0.6 }}>{SETUP.presetsLabel}</span>
          <button
            type="button"
            className="btn btn-ghost"
            style={{ padding: '4px 12px', fontSize: '12.5px' }}
            disabled={busy}
            onClick={() => setValues(apply(REHEARSAL))}
          >
            {SETUP.rehearsalPreset}
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            style={{ padding: '4px 12px', fontSize: '12.5px' }}
            disabled={busy}
            onClick={() => setValues(apply(SEMINAR))}
          >
            {SETUP.seminarPreset}
          </button>
        </div>

        {FIELDS.map((field) => (
          <div className="field" key={field.key}>
            <label htmlFor={field.id}>{field.label}</label>
            <input
              className="input"
              id={field.id}
              inputMode="numeric"
              value={values[field.key]}
              disabled={busy}
              onChange={(event) =>
                setValues((current) => ({ ...current, [field.key]: event.target.value }))
              }
            />
          </div>
        ))}
      </div>

      {invalid && (
        <p role="alert" style={{ margin: 0, color: 'var(--color-accent-700)', fontWeight: 600 }}>
          {SETUP.invalid}
        </p>
      )}
      {error && (
        <p role="alert" style={{ margin: 0, color: 'var(--color-accent-700)', fontWeight: 600 }}>
          {error}
        </p>
      )}

      <button
        type="button"
        className="btn btn-primary"
        style={{ fontSize: '17px', padding: '14px', maxWidth: '480px' }}
        disabled={busy}
        onClick={submit}
      >
        {busy ? SETUP.creating : SETUP.create}
      </button>
    </Column>
  );
};
