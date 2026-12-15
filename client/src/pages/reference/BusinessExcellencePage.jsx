import { useEffect, useState } from 'react';
import awardsFallback from '../../data/awards.content.json';
import reference from '../../data/reference.generated.json';
import { api } from '../../api.js';
import SubscriberVerification from '../../components/SubscriberVerification.jsx';
import AwardInvitationAccess from '../../components/AwardInvitationAccess.jsx';
import { awardsAssets } from '../../awardsAssets.js';

function AwardAccordionBody({ section }) {
  if (section.type === 'timeline')
    return (
      <div className="award-timeline-cards">
        {section.items?.map((item) => (
          <article key={item.title}>
            <b>{item.title}</b>
            <h3>{item.date}</h3>
            <p>{item.body}</p>
          </article>
        ))}
      </div>
    );
  if (section.type === 'ordered')
    return (
      <ol>
        {section.items?.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ol>
    );
  if (section.type === 'sections')
    return (
      <>
        {section.sections?.map((group) => (
          <section className="award-copy-group" key={group.title}>
            <h3>{group.title}</h3>
            <ul>
              {group.items?.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </section>
        ))}
      </>
    );
  return (
    <>
      {section.intro && <p className="award-intro">{section.intro}</p>}
      {section.groups?.map((group) => (
        <section className="award-copy-group" key={group.title}>
          <h3>{group.title}</h3>
          <ul>
            {group.bullets?.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
          {group.link && (
            <p>
              Guideline and Eligibility Criteria: <a href={group.link}>{group.linkText || 'Click Here'}</a>
            </p>
          )}
        </section>
      ))}
    </>
  );
}

export default function BusinessExcellencePage({ path, ui }) {
  const { SiteHeader, YoutubeVideo, Gallery, Contacts, Footer, asset } = ui;
  const [open, setOpen] = useState('');
  const [content, setContent] = useState(awardsFallback);
  const [selected, setSelected] = useState([]);
  const [step, setStep] = useState(1);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [subscriber, setSubscriber] = useState({ claim: false, verified: false });
  const [invite, setInvite] = useState(null);
  const [confirmation, setConfirmation] = useState(null);
  const inviteOnly =
    content.registrationMode !== 'public' ||
    Boolean(new URLSearchParams(window.location.hash.slice(1)).get('invite')) ||
    Boolean(invite?.verified);
  const eventYear = Number(content.eventYear) || 2027;
  const pageAssets = awardsAssets(content);

  useEffect(() => {
    api('/public/awards')
      .then((data) =>
        setContent({
          ...awardsFallback,
          ...data,
          accordions: data.accordions?.length ? data.accordions : awardsFallback.accordions,
        }),
      )
      .catch(() => {});
  }, []);

  const categories = (content.accordions?.find((item) => item.key === 'categories')?.groups || []).map(
    (item) => item.title,
  );
  const toggle = (category) =>
    setSelected(
      selected.includes(category) ? selected.filter((item) => item !== category) : [...selected, category],
    );

  async function submit(event) {
    event.preventDefault();
    if (!invite?.feeWaived && subscriber.claim && !subscriber.verified) {
      setMessage('Verify your subscription or choose the normal fee before continuing.');
      return;
    }
    setBusy(true);
    setMessage('');
    try {
      const fields = Object.fromEntries(new FormData(event.currentTarget));
      const result = await api('/public/award-applications', {
        method: 'POST',
        body: JSON.stringify({
          ...fields,
          categories: selected,
          event_year: eventYear,
          claim_subscriber_discount: !invite?.feeWaived && subscriber.claim && subscriber.verified,
        }),
      });
      if (result.status === 'confirmed') {
        setConfirmation(result);
        return;
      }
      window.location.assign(result.checkoutUrl);
    } catch (error) {
      setMessage(error.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="reference-site awards-page">
      <SiteHeader path={path} section="awards" />
      <section className="awards-video-hero">
        <YoutubeVideo url={content.heroYoutubeUrl} background title="Business Excellence Awards film" />
      </section>
      <section className="awards-about" id="about">
        <div className="awards-about-visual">
          <img src={pageAssets.introImageUrl} alt="Retail Jeweller Business Excellence Awards gala" />
        </div>
        <div className="awards-about-copy">
          <h1>The Retail Jeweller India Business Excellence Awards</h1>
          <span className="red-rule" />
          <p>
            In a dynamic and competitive jewellery industry, excellence is reflected in every aspect of a
            business, from bold ideas and breakthrough strategies to technology, customer experience,
            workplace culture, growth and meaningful impact.
          </p>
          <p>
            The Retail Jeweller Business Excellence Awards recognises the achievements and initiatives of
            businesses and individuals that are setting new benchmarks and advancing jewellery retail.
          </p>
          <p>
            Across business models, markets and stages of growth, the awards celebrate excellence that is
            shaping a stronger future for the industry.
          </p>
          <div className="awards-partner">
            <span>{content.partnerLabel || 'Knowledge Partner'}</span>
            <img src={content.partnerLogoUrl || asset('partners/deloitte-logo-black.jpg')} alt="Deloitte" />
          </div>
        </div>
      </section>
      <section className="award-accordions" id="guidelines">
        {content.accordions?.map((section) => (
          <div id={section.key === 'timeline' ? 'timeline' : undefined} key={section.key}>
            <button
              aria-expanded={open === section.key}
              onClick={() => setOpen(open === section.key ? '' : section.key)}
            >
              {section.title}
              <span>{open === section.key ? '⌃' : '⌄'}</span>
            </button>
            {open === section.key && (
              <div className="accordion-panel">
                <AwardAccordionBody section={section} />
              </div>
            )}
          </div>
        ))}
      </section>
      <section className="award-form" id="categories">
        {confirmation || invite?.confirmed ? (
          <div role="status" className="award-contact-grid">
            <div className="wide">
              <h2>Registration confirmed</h2>
              <p>Thank you. Your Business Excellence Awards registration has been submitted successfully.</p>
              {confirmation?.applicationId && <p>Application reference: {confirmation.applicationId}</p>}
            </div>
          </div>
        ) : inviteOnly && !invite?.verified ? (
          <AwardInvitationAccess onAccess={setInvite} />
        ) : inviteOnly && invite.used ? (
          <div>
            <h2>Application already submitted</h2>
            {invite.feeWaived && invite.checkoutUrl ? (
              <>
                <button
                  className="ref-button"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    setMessage('');
                    try {
                      const id = new URL(invite.checkoutUrl, window.location.origin).searchParams.get(
                        'application',
                      );
                      setConfirmation(
                        await api(`/public/award-applications/${encodeURIComponent(id)}/register`, {
                          method: 'POST',
                        }),
                      );
                    } catch (error) {
                      setMessage(error.message);
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  {busy ? 'Submitting…' : 'Register'}
                </button>
                {message && <p role="alert">{message}</p>}
              </>
            ) : (
              invite.checkoutUrl && (
                <a className="ref-button" href={invite.checkoutUrl}>
                  Resume payment
                </a>
              )
            )}
          </div>
        ) : (
          <>
            {invite?.feeWaived ? (
              <p role="status">
                Your registration fee has been waived by the organiser. No payment is required for this
                invitation.
              </p>
            ) : (
              <SubscriberVerification onChange={setSubscriber} eventYear={eventYear} />
            )}
            <div className="steps">
              <b className={step === 1 ? 'active' : ''}>
                1<small>Apply</small>
              </b>
              <i />
              <b className={step === 2 ? 'active' : ''}>
                2<small>Contact Info</small>
              </b>
            </div>
            {step === 1 ? (
              <>
                <h2>
                  Select the categories to submit the nominations for the Business Excellence Awards{' '}
                  {eventYear}
                </h2>
                <p className="award-guidelines-link">
                  <a href={pageAssets.guidelinesUrl} target="_blank" rel="noreferrer">
                    Submission Guidelines
                  </a>
                </p>
                <div className="award-category-grid">
                  {categories.map((item) => (
                    <label key={item}>
                      <input
                        type="checkbox"
                        checked={selected.includes(item)}
                        onChange={() => toggle(item)}
                      />
                      <span>{item}</span>
                    </label>
                  ))}
                </div>
                <button
                  className="ref-button"
                  disabled={
                    !selected.length || (!invite?.feeWaived && subscriber.claim && !subscriber.verified)
                  }
                  onClick={() => setStep(2)}
                >
                  Continue to Registration
                </button>
              </>
            ) : (
              <form onSubmit={submit}>
                <h2>Contact information</h2>
                <div className="award-contact-grid">
                  <label>
                    Full Name
                    <input name="full_name" required />
                  </label>
                  <label>
                    Company
                    <input name="company" required />
                  </label>
                  <label>
                    Mobile Number
                    <input
                      name="mobile"
                      key={`mobile-${subscriber.verified ? subscriber.contact : ''}`}
                      defaultValue={
                        subscriber.verified && subscriber.channel === 'whatsapp' ? subscriber.contact : ''
                      }
                      required
                    />
                  </label>
                  <label>
                    Email
                    <input
                      name="email"
                      type="email"
                      key={`email-${subscriber.verified ? subscriber.contact : ''}`}
                      defaultValue={
                        inviteOnly
                          ? invite.email
                          : subscriber.verified && subscriber.channel === 'email'
                            ? subscriber.contact
                            : ''
                      }
                      readOnly={inviteOnly}
                      required
                    />
                  </label>
                  <label>
                    Coordinator Name
                    <input name="coordinator_name" required />
                  </label>
                  <label>
                    Coordinator Number
                    <input name="coordinator_number" required />
                  </label>
                  <label className="wide">
                    GSTIN
                    <input name="gstin" />
                  </label>
                  <label>
                    City
                    <input name="city" required />
                  </label>
                  <label>
                    State
                    <input name="state" required />
                  </label>
                  <label className="wide">
                    Billing Address
                    <textarea name="billing_address" rows="3" />
                  </label>
                </div>
                {message && <p className="form-error">{message}</p>}
                <div className="form-actions">
                  <button type="button" className="ref-button light" onClick={() => setStep(1)}>
                    Back
                  </button>
                  <button className="ref-button" disabled={busy}>
                    {busy ? 'Submitting…' : invite?.feeWaived ? 'Register' : 'Proceed to Payment'}
                  </button>
                </div>
              </form>
            )}
          </>
        )}
      </section>
      <Gallery items={reference.awards.gallery} />
      <Contacts variant="awards" />
      <Footer />
    </div>
  );
}
