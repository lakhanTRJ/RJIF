import { useState } from 'react';
import { speakerText, sortSpeakers } from '../speakerText.js';

function SpeakerPortrait({ speaker }) {
  const [failed, setFailed] = useState(false);
  if (!speaker.image || failed)
    return (
      <div className="speaker-placeholder" aria-hidden="true">
        {speaker.name
          .split(/\s+/)
          .slice(0, 2)
          .map((part) => part[0])
          .join('')}
      </div>
    );
  return (
    <img
      src={speaker.image}
      alt={speaker.name}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
    />
  );
}
export function SpeakerGrid({ speakers, limit, portraits = true, onEdit }) {
  const ordered = sortSpeakers(speakers);
  const visible = limit ? ordered.slice(0, limit) : ordered;
  return (
    <div className={`speaker-grid ${portraits ? '' : 'speaker-grid-text'}`}>
      {visible.map((speaker, index) => (
        <article className="speaker-card" key={speaker.id || `${speaker.name}-${index}`}>
          {portraits &&
            (onEdit ? (
              <button
                className="speaker-edit-portrait"
                type="button"
                onClick={() => onEdit(speaker)}
                aria-label={`Edit ${speakerText(speaker.name)}`}
              >
                <SpeakerPortrait
                  key={speaker.image || 'missing'}
                  speaker={{ ...speaker, name: speakerText(speaker.name) }}
                />
              </button>
            ) : (
              <SpeakerPortrait
                key={speaker.image || 'missing'}
                speaker={{ ...speaker, name: speakerText(speaker.name) }}
              />
            ))}
          <div>
            <h3>
              {onEdit ? (
                <button className="speaker-edit-name" type="button" onClick={() => onEdit(speaker)}>
                  {speakerText(speaker.name)}
                </button>
              ) : (
                speakerText(speaker.name)
              )}
            </h3>
            <p>{speakerText(speaker.role)}</p>
            {onEdit && (
              <small className="speaker-admin-status">
                {speaker.event_year || 'Year not set'} · {speaker.is_published ? 'Published' : 'Hidden'}
                {speaker.is_featured ? ' · Homepage' : ''}
                {!speaker.image ? ' · Photo missing — upload a portrait' : ''}
              </small>
            )}
          </div>
        </article>
      ))}
    </div>
  );
}
