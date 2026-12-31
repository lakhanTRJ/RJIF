import RegistrationPassLabels from '../components/admin/RegistrationPassLabels.jsx';
import RegistrationCoordinator from '../components/admin/RegistrationCoordinator.jsx';
import RegistrationDelegateNames from '../components/admin/RegistrationDelegateNames.jsx';
const EventOperations = lazy(() => import('../components/admin/EventOperations.jsx'));
import { numberInputValue } from '../inputValues.js';
import ForumVisibilitySettings from '../components/admin/ForumVisibilitySettings.jsx';
import { lazy, Suspense, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import AwardInvitationAdmin from '../components/AwardInvitationAdmin.jsx';
import PaymentStatusFilter, {
  paymentStatusLabel,
  usePaymentStatusFilter,
} from '../components/admin/PaymentStatusFilter.jsx';
import ImageUploadField from '../components/admin/ImageUploadField.jsx';
import SpeakerManager from '../components/admin/SpeakerManager.jsx';
import AwardsEditorPopup from '../components/admin/AwardsEditorPopup.jsx';
import DetailsPopup from '../components/admin/DetailsPopup.jsx';
const AwardRegistrations = lazy(() => import('../components/admin/AwardRegistrations.jsx'));
import DocumentUploadField from '../components/admin/DocumentUploadField.jsx';
const AdminCheckIn = lazy(() => import('../components/admin/AdminCheckIn.jsx'));
import AdminNavigation from '../components/admin/AdminNavigation.jsx';
import ManualRegistrationForm from '../components/admin/ManualRegistrationForm.jsx';
import RegistrationPasses from '../components/admin/RegistrationPasses.jsx';
import RichTextEditor from '../components/admin/RichTextEditor.jsx';
const TeamAccounts = lazy(() => import('../components/admin/TeamAccounts.jsx'));
import ManualAwardForm from '../components/admin/ManualAwardForm.jsx';
const ServiceProviders = lazy(() => import('../components/admin/ServiceProviders.jsx'));
const MagazineSubscribers = lazy(() => import('../components/admin/MagazineSubscribers.jsx'));
import ExcelDownload from '../components/admin/ExcelDownload.jsx';
import DeleteUnpaidDuplicate from '../components/admin/DeleteUnpaidDuplicate.jsx';
import { awardsAssets } from '../awardsAssets.js';
import { adminRoutes } from '../components/admin/adminRoutes.js';
import '../admin.css';
import '../admin-updates.css';
import '../admin-checkin.css';
import '../admin-interface.css';
import '../admin-refresh.css';

function Input({ label, value, onChange, type = 'text', name, required = false }) {
  const props = {
    name,
    value: value ?? '',
    required,
    onChange: (e) => onChange?.(type === 'number' ? numberInputValue(e.target.value) : e.target.value),
  };
  return (
    <label>
      {label}
      {type === 'textarea' ? <textarea {...props} /> : <input {...props} type={type} />}
    </label>
  );
}
function NormalAccordionEditor({ value, onChange }) {
  const changeList = (key, index, patch) =>
    onChange({
      ...value,
      [key]: (value[key] || []).map((row, i) =>
        i === index ? (typeof patch === 'function' ? patch(row) : { ...row, ...patch }) : row,
      ),
    });
  const remove = (key, index) =>
    onChange({ ...value, [key]: (value[key] || []).filter((_, i) => i !== index) });
  if (value.type === 'timeline')
    return (
      <div className="admin-nested">
        {(value.items || []).map((item, index) => (
          <fieldset key={index}>
            <legend>Timeline card {index + 1}</legend>
            <Input
              label="Heading"
              value={item.title}
              onChange={(title) => changeList('items', index, { title })}
            />
            <Input label="Date" value={item.date} onChange={(date) => changeList('items', index, { date })} />
            <Input
              label="Description"
              type="textarea"
              value={item.body}
              onChange={(body) => changeList('items', index, { body })}
            />
            <button className="button small secondary" onClick={() => remove('items', index)}>
              Remove card
            </button>
          </fieldset>
        ))}
        <button
          className="button small secondary"
          onClick={() =>
            onChange({
              ...value,
              items: [...(value.items || []), { title: 'New milestone', date: '', body: '' }],
            })
          }
        >
          Add timeline card
        </button>
      </div>
    );
  if (value.type === 'ordered')
    return (
      <div className="admin-nested">
        {(value.items || []).map((item, index) => (
          <div className="admin-inline" key={index}>
            <Input
              label={`Item ${index + 1}`}
              value={item}
              onChange={(text) =>
                onChange({ ...value, items: value.items.map((row, i) => (i === index ? text : row)) })
              }
            />
            <button className="button small secondary" onClick={() => remove('items', index)}>
              Remove
            </button>
          </div>
        ))}
        <button
          className="button small secondary"
          onClick={() => onChange({ ...value, items: [...(value.items || []), 'New item'] })}
        >
          Add item
        </button>
      </div>
    );
  if (value.type === 'sections')
    return (
      <div className="admin-nested">
        {(value.sections || []).map((group, index) => (
          <fieldset key={index}>
            <legend>Content section {index + 1}</legend>
            <Input
              label="Heading"
              value={group.title}
              onChange={(title) => changeList('sections', index, { title })}
            />
            {(group.items || []).map((item, itemIndex) => (
              <div className="admin-inline" key={itemIndex}>
                <Input
                  label={`Description ${itemIndex + 1}`}
                  type="textarea"
                  value={item}
                  onChange={(text) =>
                    changeList('sections', index, (row) => ({
                      ...row,
                      items: row.items.map((entry, i) => (i === itemIndex ? text : entry)),
                    }))
                  }
                />
                <button
                  className="button small secondary"
                  onClick={() =>
                    changeList('sections', index, (row) => ({
                      ...row,
                      items: row.items.filter((_, i) => i !== itemIndex),
                    }))
                  }
                >
                  Remove
                </button>
              </div>
            ))}
            <button
              className="button small secondary"
              onClick={() =>
                changeList('sections', index, (row) => ({
                  ...row,
                  items: [...(row.items || []), 'New description'],
                }))
              }
            >
              Add description
            </button>{' '}
            <button className="button small secondary" onClick={() => remove('sections', index)}>
              Remove section
            </button>
          </fieldset>
        ))}
        <button
          className="button small secondary"
          onClick={() =>
            onChange({ ...value, sections: [...(value.sections || []), { title: 'New heading', items: [] }] })
          }
        >
          Add content section
        </button>
      </div>
    );
  return (
    <div className="admin-nested">
      <Input
        label="Introductory description"
        type="textarea"
        value={value.intro || ''}
        onChange={(intro) => onChange({ ...value, intro })}
      />
      {(value.groups || []).map((group, index) => (
        <fieldset key={index}>
          <legend>Content block {index + 1}</legend>
          <Input
            label="Heading"
            value={group.title}
            onChange={(title) => changeList('groups', index, { title })}
          />
          {(group.bullets || []).map((bullet, bulletIndex) => (
            <div className="admin-inline" key={bulletIndex}>
              <Input
                label={`Description ${bulletIndex + 1}`}
                type="textarea"
                value={bullet}
                onChange={(text) =>
                  changeList('groups', index, (row) => ({
                    ...row,
                    bullets: row.bullets.map((entry, i) => (i === bulletIndex ? text : entry)),
                  }))
                }
              />
              <button
                className="button small secondary"
                onClick={() =>
                  changeList('groups', index, (row) => ({
                    ...row,
                    bullets: row.bullets.filter((_, i) => i !== bulletIndex),
                  }))
                }
              >
                Remove
              </button>
            </div>
          ))}
          <button
            className="button small secondary"
            onClick={() =>
              changeList('groups', index, (row) => ({
                ...row,
                bullets: [...(row.bullets || []), 'New description'],
              }))
            }
          >
            Add description
          </button>
          <Input
            label="Optional link URL"
            value={group.link || ''}
            onChange={(link) => changeList('groups', index, { link })}
          />
          <DocumentUploadField
            label="Or upload a PDF for this link"
            value={group.link || ''}
            title={group.title || `Business Excellence Awards content block ${index + 1}`}
            onChange={(link) => changeList('groups', index, { link })}
          />
          <Input
            label="Link text"
            value={group.linkText || 'Click Here'}
            onChange={(linkText) => changeList('groups', index, { linkText })}
          />
          <button className="button small secondary" onClick={() => remove('groups', index)}>
            Remove content block
          </button>
        </fieldset>
      ))}
      <button
        className="button small secondary"
        onClick={() =>
          onChange({
            ...value,
            groups: [
              ...(value.groups || []),
              { title: 'New heading', bullets: [], link: '', linkText: 'Click Here' },
            ],
          })
        }
      >
        Add heading/content block
      </button>
    </div>
  );
}
function ForumPicker({ forum, setForum }) {
  return (
    <div className="forum-picker">
      <button className={forum === 'india' ? 'active' : ''} onClick={() => setForum('india')}>
        India Forum
      </button>
      <button className={forum === 'south' ? 'active' : ''} onClick={() => setForum('south')}>
        South Forum
      </button>
    </div>
  );
}
function normalizeForumContent(data) {
  const result = data || { settings: {}, speakers: [], agenda: [], gallery: [] };
  let stats = result.settings?.overview_stats;
  if (typeof stats === 'string') {
    try {
      stats = JSON.parse(stats);
    } catch {
      stats = [];
    }
  }
  if (!Array.isArray(stats)) stats = [];
  return { ...result, settings: { ...(result.settings || {}), overview_stats: stats } };
}

export default function AdminPanel() {
  const location = useLocation(),
    navigate = useNavigate(),
    section = location.pathname.split('/')[2] || 'pages';
  const [role, setRole] = useState('editor'),
    [notice, setNotice] = useState(''),
    [forum, setForum] = useState('india'),
    [complimentaryLink, setComplimentaryLink] = useState('');
  const [pages, setPages] = useState([]),
    [products, setProducts] = useState([]),
    [articles, setArticles] = useState([]),
    [media, setMedia] = useState([]),
    [submissions, setSubmissions] = useState([]);
  const [registrations, setRegistrations] = useState([]);
  const [coordinators, setCoordinators] = useState([]);
  const [coordinatorsReady, setCoordinatorsReady] = useState(false);
  const [coordinatorsError, setCoordinatorsError] = useState('');
  const [registrationNameRevision, setRegistrationNameRevision] = useState(0);
  useEffect(() => {
    if (section !== 'registrations' || role !== 'administrator') return;
    let active = true;
    setCoordinatorsReady(false);
    setCoordinatorsError('');
    api('/admin/registration-coordinators')
      .then((rows) => {
        if (active) {
          setCoordinators(rows);
          setCoordinatorsReady(true);
        }
      })
      .catch((error) => {
        if (active) setCoordinatorsError(error.message);
      });
    return () => {
      active = false;
    };
  }, [section, role]);
  const [speakerYearFilter, setSpeakerYearFilter] = useState('');
  const [eventOperationsEnabled, setEventOperationsEnabled] = useState(false);
  useEffect(() => setSpeakerYearFilter(''), [forum]);
  const [eventStaff, setEventStaff] = useState([]);
  const [highlights, setHighlights] = useState([]),
    [testimonials, setTestimonials] = useState([]);
  const [awards, setAwards] = useState({
    content: { heroYoutubeUrl: '', partnerLabel: 'Associate Partner', partnerLogoUrl: '', accordions: [] },
    applications: [],
  });
  const [felicitation, setFelicitation] = useState({ hero_youtube_url: '' });
  const registrationFilter = usePaymentStatusFilter('registrations', section, registrations);
  const awardFilter = usePaymentStatusFilter('awards', section, awards.applications);
  const [newArticleBody, setNewArticleBody] = useState('');
  const [showArticleCreate, setShowArticleCreate] = useState(false);
  const [editingArticleId, setEditingArticleId] = useState(null);
  const [articleSearch, setArticleSearch] = useState('');
  const [articleSaving, setArticleSaving] = useState(false);
  const [complimentaryBusy, setComplimentaryBusy] = useState(false);
  const [content, setContent] = useState({ settings: {}, speakers: [], agenda: [], gallery: [] });
  const notify = (message) => setNotice(message);
  const update = (key, index, patch) =>
    setContent({
      ...content,
      [key]: content[key].map((row, i) => (i === index ? { ...row, ...patch } : row)),
    });
  const updateAwardAccordion = (index, next) =>
    setAwards({
      ...awards,
      content: {
        ...awards.content,
        accordions: awards.content.accordions.map((row, i) => (i === index ? next : row)),
      },
    });
  const updateHighlight = (id, patch) =>
    setHighlights(highlights.map((row) => (row.id === id ? { ...row, ...patch } : row)));
  const reloadForum = async () =>
    setContent(
      normalizeForumContent(
        await api(`/admin/forums/${forum}${section === 'speakers' ? '?section=speakers' : ''}`),
      ),
    );
  useEffect(() => {
    api('/admin/session')
      .then((s) => {
        setRole(s.role);
        setEventOperationsEnabled(Boolean(s.features?.eventOperations));
        if (s.role === 'event_staff' && section !== 'check-in') navigate('/admin/check-in');
        if (s.role === 'article_publisher' && !['articles', 'media'].includes(section))
          navigate('/admin/articles');
        if (s.role !== 'administrator' && ['team-accounts', 'magazine-subscribers'].includes(section))
          navigate('/admin/articles');
      })
      .catch(() => navigate('/admin/login'));
  }, [navigate, section]);
  useEffect(() => {
    const load = {
      pages: () => api('/admin/pages').then(setPages),
      passes: () => api('/admin/products').then(setProducts),
      highlights: () => api('/admin/highlights').then(setHighlights),
      awards: () => api('/admin/awards').then(setAwards),
      felicitation: () => api('/admin/felicitation').then(setFelicitation),
      articles: () => api('/admin/articles').then(setArticles),
      media: () => api('/admin/media').then(setMedia),
      submissions: () => api('/admin/submissions').then(setSubmissions),
      registrations: () => api('/admin/registrations').then(setRegistrations),
      'event-staff': () => api('/admin/event-staff').then(setEventStaff),
    };
    load[section]?.().catch((e) => notify(e.message));
  }, [section]);
  useEffect(() => {
    if (['home', 'speakers', 'agenda', 'gallery', 'footer'].includes(section))
      api(`/admin/forums/${forum}${section === 'speakers' ? '?section=speakers' : ''}`)
        .then((data) => setContent(normalizeForumContent(data)))
        .catch((e) => notify(e.message));
  }, [section, forum]);
  useEffect(() => {
    if (section === 'testimonials')
      api(`/admin/testimonials?forum=${forum}`)
        .then(setTestimonials)
        .catch((e) => notify(e.message));
  }, [section, forum]);
  async function logout() {
    await api('/admin/logout', { method: 'POST' });
    navigate('/admin/login');
  }
  async function saveSettings() {
    await api(`/admin/forums/${forum}/settings`, { method: 'PUT', body: JSON.stringify(content.settings) });
    await reloadForum();
    notify('Settings saved.');
  }
  async function uploadMedia(event) {
    event.preventDefault();
    const form = event.currentTarget;
    await api('/admin/media', { method: 'POST', body: new FormData(form) });
    form.reset();
    setMedia(await api('/admin/media'));
    notify('Media uploaded.');
  }

  const currentRoute = adminRoutes.find((row) => row[0] === section);
  return (
    <main className="admin-shell">
      <AdminNavigation
        role={role}
        section={section}
        onLogout={logout}
        eventOperationsEnabled={eventOperationsEnabled}
      />
      <section className="admin-content">
        <div className="admin-heading">
          <div>
            <p className="eyebrow">
              {section === 'check-in'
                ? 'Gate operations'
                : section === 'event-operations'
                  ? 'Event management'
                  : 'Website management'}
            </p>
            <h1>{currentRoute?.[1]}</h1>
            <p>{currentRoute?.[2]}</p>
          </div>
          <span className="admin-role">{role.replace('_', ' ')}</span>
        </div>
        {notice && (
          <p className="notice" role="status">
            {notice}
            <button type="button" onClick={() => setNotice('')} aria-label="Dismiss notification">
              ×
            </button>
          </p>
        )}

        <Suspense key={section} fallback={<p role="status">Loading section…</p>}>
          {section === 'event-operations' && role === 'administrator' && <EventOperations />}
          {section === 'check-in' && <AdminCheckIn />}
          {section === 'team-accounts' && role === 'administrator' && <TeamAccounts />}
          {section === 'magazine-subscribers' && role === 'administrator' && <MagazineSubscribers />}
          {section === 'service-providers' && role === 'administrator' && <ServiceProviders />}
          {section === 'registrations' && (
            <section>
              {role === 'administrator' && <ExcelDownload kind="registrations" notify={notify} />}
              {role === 'administrator' && (
                <a
                  className="button small secondary"
                  href="/admin/event-operations?section=delegates&email=preview"
                >
                  Email registered delegates
                </a>
              )}
              <p>
                Complimentary requests using approval links issue QR passes only after you approve the
                company. Administrators can confirm an offline payment here.
              </p>
              {role === 'administrator' && (
                <AwardsEditorPopup title="Add manual / NEFT registration" actionsOnly>
                  <ManualRegistrationForm
                    onCreated={async () => setRegistrations(await api('/admin/registrations'))}
                  />
                </AwardsEditorPopup>
              )}
              <PaymentStatusFilter kind="registrations" filter={registrationFilter} />
              {coordinatorsError && (
                <p role="alert">Could not load coordinators: {coordinatorsError}. Reload to try again.</p>
              )}
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Company</th>
                      <th>Pass</th>
                      <th>Amount</th>
                      <th>Status</th>
                      <th>Details</th>
                      <th>Coordinated by</th>
                    </tr>
                  </thead>
                  <tbody>
                    {registrationFilter.rows.map((row) => (
                      <tr key={row.id}>
                        <td>
                          <button
                            type="button"
                            className="award-registration-name"
                            onClick={() =>
                              document.getElementById(`registration-dialog-${row.id}`).showModal()
                            }
                          >
                            {row.customer_name}
                          </button>
                        </td>
                        <td>{row.company}</td>
                        <td>{row.product_name}</td>
                        <td>₹{(Number(row.total_paise) / 100).toLocaleString('en-IN')}</td>
                        <td>
                          {row.complimentary_approval
                            ? { pending: 'Awaiting approval', approved: 'Approved', rejected: 'Rejected' }[
                                row.complimentary_approval
                              ]
                            : paymentStatusLabel(row.status)}
                        </td>
                        <td>
                          <DetailsPopup
                            id={`registration-dialog-${row.id}`}
                            title={`Registration: ${row.customer_name}`}
                          >
                            <dl className="award-registration-details">
                              {[
                                ['Name', row.customer_name],
                                ['Company', row.company],
                                ['Email', row.email],
                                ['Mobile', row.phone],
                                ['GSTIN', row.gstin],
                                ['Billing address', row.billing_address],
                                ['Reference', row.public_id],
                                ['Registered', new Date(row.created_at).toLocaleString()],
                                ['Pass', row.product_name],
                                ['Amount', `₹${(Number(row.total_paise) / 100).toLocaleString('en-IN')}`],
                                ['Requested passes', row.quantity],
                                ['Approval', row.complimentary_approval],
                                ['Attendees / passes issued', `${row.attendee_count} / ${row.pass_count}`],
                                ['Status', paymentStatusLabel(row.status)],
                                ['Payment method', row.payment_method],
                                ['Payment reference', row.payment_reference],
                                ['Paid at', row.paid_at ? new Date(row.paid_at).toLocaleString() : '—'],
                                ['Payment notes', row.payment_notes],
                              ].map(([label, value]) => (
                                <div key={label}>
                                  <dt>{label}</dt>
                                  <dd>{value || '—'}</dd>
                                </div>
                              ))}
                            </dl>

                            {role === 'administrator' && (
                              <RegistrationDelegateNames
                                orderId={row.id}
                                onSaved={() => setRegistrationNameRevision((n) => n + 1)}
                              />
                            )}
                            {role === 'administrator' && row.product_kind === 'delegate_pass' && (
                              <RegistrationPassLabels
                                orderId={row.id}
                                onSaved={() => setRegistrationNameRevision((n) => n + 1)}
                              />
                            )}
                            <RegistrationPasses
                              key={`${row.id}-${registrationNameRevision}`}
                              orderId={row.id}
                              notify={notify}
                            />
                            {row.complimentary_approval === 'pending' && role === 'administrator' && (
                              <div>
                                <p>
                                  Review the company and attendee details. The saved company limit is checked
                                  on approval. No passes are issued before approval.
                                </p>
                                {['approve', 'reject'].map((action) => (
                                  <button
                                    key={action}
                                    className="button small"
                                    onClick={async () => {
                                      if (
                                        !window.confirm(
                                          `${action === 'approve' ? 'Approve and issue passes for' : 'Reject'} ${row.company}?`,
                                        )
                                      )
                                        return;
                                      try {
                                        await api(`/admin/registrations/${row.id}/complimentary/${action}`, {
                                          method: 'POST',
                                        });
                                        setRegistrations(await api('/admin/registrations'));
                                        notify(
                                          action === 'approve'
                                            ? 'Company approved. Passes issued and email queued.'
                                            : 'Request rejected. No passes issued.',
                                        );
                                      } catch (error) {
                                        notify(error.message);
                                      }
                                    }}
                                  >
                                    {action === 'approve'
                                      ? 'Approve company and issue passes'
                                      : 'Reject request'}
                                  </button>
                                ))}
                              </div>
                            )}

                            {role === 'administrator' &&
                              !row.complimentary_approval &&
                              row.status !== 'paid' && (
                                <DeleteUnpaidDuplicate
                                  kind="registrations"
                                  row={row}
                                  paidRows={registrations}
                                  notify={notify}
                                  onDeleted={async () => setRegistrations(await api('/admin/registrations'))}
                                />
                              )}
                            {!row.complimentary_approval &&
                            (row.status !== 'paid' ||
                              (Number(row.pass_count) === 0 && Number(row.attendee_count) > 0)) ? (
                              <button
                                className="button small"
                                disabled={role !== 'administrator'}
                                onClick={async () => {
                                  await api(`/admin/registrations/${row.id}/mark-paid`, { method: 'POST' });
                                  setRegistrations(await api('/admin/registrations'));
                                  notify('Payment confirmed and passes issued.');
                                }}
                              >
                                Mark paid
                              </button>
                            ) : (
                              Number(row.pass_count) > 0 && (
                                <button
                                  className="button small secondary"
                                  disabled={role !== 'administrator'}
                                  onClick={async () => {
                                    try {
                                      await api(`/admin/registrations/${row.id}/send-passes`, {
                                        method: 'POST',
                                      });
                                      notify('Pass email queued. Delivery depends on the email provider.');
                                    } catch (error) {
                                      notify(error.message);
                                    }
                                  }}
                                >
                                  Email passes
                                </button>
                              )
                            )}
                          </DetailsPopup>
                        </td>
                        <td>
                          {role === 'administrator' && row.product_kind === 'delegate_pass' ? (
                            <RegistrationCoordinator
                              row={row}
                              people={coordinators}
                              ready={coordinatorsReady}
                              onCreated={(person) =>
                                setCoordinators((previous) =>
                                  [...previous.filter((p) => p.id !== person.id), person].sort((a, b) =>
                                    a.name.localeCompare(b.name),
                                  ),
                                )
                              }
                              onAssigned={(patch) =>
                                setRegistrations((previous) =>
                                  previous.map((registration) =>
                                    registration.id === row.id
                                      ? {
                                          ...registration,
                                          coordinator_id: patch.coordinator_id,
                                          coordinator_name: patch.coordinator_name,
                                        }
                                      : registration,
                                  ),
                                )
                              }
                            />
                          ) : (
                            row.coordinator_name || '—'
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
          {section === 'event-staff' && (
            <section>
              <p>
                Event staff accounts can only open the check-in scanner and attendance list. They cannot edit
                website content, passes, payments, or other admin settings.
              </p>
              <form
                className="admin-card"
                onSubmit={async (event) => {
                  event.preventDefault();
                  const form = event.currentTarget;
                  await api('/admin/event-staff', {
                    method: 'POST',
                    body: JSON.stringify(Object.fromEntries(new FormData(form))),
                  });
                  form.reset();
                  setEventStaff(await api('/admin/event-staff'));
                  notify('Event staff account created.');
                }}
              >
                <h2>Create event staff login</h2>
                <label>
                  Email
                  <input name="email" type="email" required />
                </label>
                <label>
                  Password (12+ characters)
                  <input name="password" type="password" minLength="12" required />
                </label>
                <button className="button small" disabled={role !== 'administrator'}>
                  Create account
                </button>
              </form>
              <div className="admin-list">
                {eventStaff.map((staff) => (
                  <article className="admin-card" key={staff.id}>
                    <h3>{staff.email}</h3>
                    <p>
                      {staff.is_active ? 'Active' : 'Disabled'}
                      {staff.last_login_at
                        ? ` · Last login ${new Date(staff.last_login_at).toLocaleString()}`
                        : ''}
                    </p>
                    <button
                      className="button small secondary"
                      onClick={async () => {
                        await api(`/admin/event-staff/${staff.id}`, {
                          method: 'PUT',
                          body: JSON.stringify({ is_active: !staff.is_active }),
                        });
                        setEventStaff(await api('/admin/event-staff'));
                      }}
                    >
                      {staff.is_active ? 'Disable' : 'Enable'}
                    </button>
                  </article>
                ))}
              </div>
            </section>
          )}

          {section === 'pages' && (
            <div className="admin-list">
              {pages.map((page, index) => (
                <article className="admin-card" key={page.id}>
                  <Input
                    label="Title"
                    value={page.title}
                    onChange={(title) => setPages(pages.map((p, i) => (i === index ? { ...p, title } : p)))}
                  />
                  <label>
                    Path
                    <input value={page.path} disabled />
                  </label>
                  <Input
                    label="SEO title"
                    value={page.seo_title}
                    onChange={(seo_title) =>
                      setPages(pages.map((p, i) => (i === index ? { ...p, seo_title } : p)))
                    }
                  />
                  <Input
                    label="SEO description"
                    type="textarea"
                    value={page.seo_description}
                    onChange={(seo_description) =>
                      setPages(pages.map((p, i) => (i === index ? { ...p, seo_description } : p)))
                    }
                  />
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={Boolean(page.is_published)}
                      onChange={(e) =>
                        setPages(
                          pages.map((p, i) => (i === index ? { ...p, is_published: e.target.checked } : p)),
                        )
                      }
                    />{' '}
                    Published
                  </label>
                  <button
                    className="button small"
                    disabled={role !== 'administrator'}
                    onClick={async () => {
                      await api(`/admin/pages/${page.id}`, { method: 'PUT', body: JSON.stringify(page) });
                      setPages(await api('/admin/pages'));
                      notify('Page saved.');
                    }}
                  >
                    Save page
                  </button>
                </article>
              ))}
            </div>
          )}

          {['home', 'footer'].includes(section) && (
            <section>
              <ForumPicker forum={forum} setForum={setForum} />
              <p>These values control the public {forum} website.</p>
              <article className="admin-card">
                {(section === 'home'
                  ? [
                      ['Speaker heading', 'speaker_heading'],
                      ['Hero YouTube URL', 'hero_youtube_url', 'url'],
                      ['Video below counters', 'content_youtube_url', 'url'],
                      ['Event date', 'event_date'],
                      ['Event location', 'event_location'],
                      ['Promotional banner link', 'quote_banner_target'],
                      ['Post-agenda button URL', 'post_agenda_banner_target'],
                      ['Post-agenda button label', 'post_agenda_banner_label'],
                      ['Pass columns', 'pass_columns', 'number'],
                      ['Gallery heading', 'gallery_heading'],
                      ['Gallery button URL', 'gallery_target_url'],
                    ]
                  : [
                      ['Footer tagline', 'footer_tagline', 'textarea'],
                      ['Copyright', 'footer_copyright', 'textarea'],
                      ['LinkedIn URL', 'linkedin_url', 'url'],
                      ['Instagram URL', 'instagram_url', 'url'],
                      ['Facebook URL', 'facebook_url', 'url'],
                      ['X URL', 'x_url', 'url'],
                      ['YouTube URL', 'youtube_url', 'url'],
                    ]
                ).map(([label, key, type]) => (
                  <Input
                    key={key}
                    label={label}
                    type={type}
                    value={content.settings?.[key]}
                    onChange={(value) =>
                      setContent({ ...content, settings: { ...content.settings, [key]: value } })
                    }
                  />
                ))}
                {section === 'home' && role === 'administrator' && <ForumVisibilitySettings />}
                {section === 'home' && (
                  <>
                    <ImageUploadField
                      label="Promotional banner image"
                      value={content.settings?.quote_banner_url}
                      onChange={(quote_banner_url) =>
                        setContent({ ...content, settings: { ...content.settings, quote_banner_url } })
                      }
                      altText={`${forum} Forum promotional banner`}
                    />
                    <small>
                      This banner image, link and visibility setting apply to both the conference and
                      exhibition pages for the selected forum. Select India or South above to manage each
                      forum’s banner.
                    </small>
                    <ImageUploadField
                      label="Post-agenda banner image"
                      value={content.settings?.post_agenda_banner_url}
                      onChange={(post_agenda_banner_url) =>
                        setContent({ ...content, settings: { ...content.settings, post_agenda_banner_url } })
                      }
                      altText="Post-agenda promotional banner"
                    />
                  </>
                )}
                {section === 'home' && (
                  <div className="admin-nested">
                    <h2>Overview statistics</h2>
                    <p>Change the number, label and optional caption shown below the overview video.</p>
                    {(content.settings?.overview_stats || []).map((stat, index) => (
                      <fieldset key={index}>
                        <legend>Statistic {index + 1}</legend>
                        <Input
                          label="Number"
                          value={stat.number}
                          onChange={(number) =>
                            setContent({
                              ...content,
                              settings: {
                                ...content.settings,
                                overview_stats: content.settings.overview_stats.map((row, i) =>
                                  i === index ? { ...row, number } : row,
                                ),
                              },
                            })
                          }
                        />
                        <Input
                          label="Label"
                          value={stat.label}
                          onChange={(label) =>
                            setContent({
                              ...content,
                              settings: {
                                ...content.settings,
                                overview_stats: content.settings.overview_stats.map((row, i) =>
                                  i === index ? { ...row, label } : row,
                                ),
                              },
                            })
                          }
                        />
                        <Input
                          label="Optional caption"
                          value={stat.caption}
                          onChange={(caption) =>
                            setContent({
                              ...content,
                              settings: {
                                ...content.settings,
                                overview_stats: content.settings.overview_stats.map((row, i) =>
                                  i === index ? { ...row, caption } : row,
                                ),
                              },
                            })
                          }
                        />
                        <button
                          type="button"
                          className="button small secondary"
                          onClick={() =>
                            setContent({
                              ...content,
                              settings: {
                                ...content.settings,
                                overview_stats: content.settings.overview_stats.filter((_, i) => i !== index),
                              },
                            })
                          }
                        >
                          Remove statistic
                        </button>
                      </fieldset>
                    ))}
                    <button
                      type="button"
                      className="button small secondary"
                      onClick={() =>
                        setContent({
                          ...content,
                          settings: {
                            ...content.settings,
                            overview_stats: [
                              ...(content.settings.overview_stats || []),
                              { number: '0', label: 'New statistic', caption: '' },
                            ],
                          },
                        })
                      }
                    >
                      Add statistic
                    </button>
                  </div>
                )}
                {section === 'home' && (
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={Boolean(content.settings?.quote_visible)}
                      onChange={(e) =>
                        setContent({
                          ...content,
                          settings: { ...content.settings, quote_visible: e.target.checked },
                        })
                      }
                    />{' '}
                    Show promotional banner
                  </label>
                )}
                {section === 'home' &&
                  ['agenda_visible', 'post_agenda_banner_visible', 'passes_visible', 'gallery_visible'].map(
                    (key) => (
                      <label className="check" key={key}>
                        <input
                          type="checkbox"
                          checked={Boolean(content.settings?.[key])}
                          onChange={(e) =>
                            setContent({
                              ...content,
                              settings: { ...content.settings, [key]: e.target.checked },
                            })
                          }
                        />{' '}
                        Show {key.replace('_visible', '').replaceAll('_', ' ')}
                      </label>
                    ),
                  )}
                <button className="button small" onClick={saveSettings}>
                  Save {section}
                </button>
              </article>
            </section>
          )}

          {section === 'speakers' && (
            <section>
              <ForumPicker forum={forum} setForum={setForum} />
              <article className="admin-card">
                <Input
                  label="Current speaker event year"
                  type="number"
                  value={content.settings.speaker_event_year || ''}
                  onChange={(speaker_event_year) =>
                    setContent({
                      ...content,
                      settings: { ...content.settings, speaker_event_year },
                    })
                  }
                />
                <p>
                  The homepage shows featured speakers from this year. Earlier years appear in Past Speakers.
                  Advance the year when the next edition opens. Leave blank to keep the existing display.
                </p>
                <button type="button" className="button small" onClick={saveSettings}>
                  Save speaker event year
                </button>
              </article>
              <label>
                Filter speakers by year
                <select
                  value={speakerYearFilter}
                  onChange={(event) => setSpeakerYearFilter(event.target.value)}
                >
                  <option value="">All years</option>
                  {[
                    ...new Set([
                      ...content.speakers.map((speaker) => String(speaker.event_year || 'unassigned')),
                      ...(content.settings.speaker_event_year
                        ? [String(content.settings.speaker_event_year)]
                        : []),
                    ]),
                  ]
                    .sort((a, b) => Number(b) - Number(a))
                    .map((year) => (
                      <option key={year} value={year}>
                        {year === 'unassigned' ? 'Year not set' : year}
                      </option>
                    ))}
                </select>
              </label>
              <SpeakerManager
                key={forum}
                forum={forum}
                eventYear={content.settings.speaker_event_year}
                speakers={content.speakers.filter(
                  (speaker) =>
                    !speakerYearFilter || String(speaker.event_year || 'unassigned') === speakerYearFilter,
                )}
                onSaved={reloadForum}
                notify={notify}
              />
            </section>
          )}

          {section === 'agenda' && (
            <section>
              <ForumPicker forum={forum} setForum={setForum} />
              <p>Hide the complete section from Homepage, or hide individual items here.</p>
              <form
                className="admin-card"
                onSubmit={async (e) => {
                  e.preventDefault();
                  const form = e.currentTarget;
                  await api(`/admin/forums/${forum}/agenda`, {
                    method: 'POST',
                    body: JSON.stringify(Object.fromEntries(new FormData(form))),
                  });
                  form.reset();
                  await reloadForum();
                  notify('Agenda item added.');
                }}
              >
                <h2>Add agenda item</h2>
                <label>
                  Number
                  <input name="number" />
                </label>
                <label>
                  Title
                  <input name="title" required />
                </label>
                <label>
                  Subtitle
                  <input name="subtitle" />
                </label>
                <label>
                  Description
                  <textarea name="body" />
                </label>
                <button className="button small">Add item</button>
              </form>
              <div className="admin-list">
                {content.agenda.map((item, index) => (
                  <article className="admin-card" key={item.id}>
                    {[
                      ['Number', 'number'],
                      ['Title', 'title'],
                      ['Subtitle', 'subtitle'],
                      ['Description', 'body', 'textarea'],
                      ['Order', 'sort_order', 'number'],
                    ].map(([label, key, type]) => (
                      <Input
                        key={key}
                        label={label}
                        type={type}
                        value={item[key]}
                        onChange={(value) => update('agenda', index, { [key]: value })}
                      />
                    ))}
                    <label className="check">
                      <input
                        type="checkbox"
                        checked={Boolean(item.is_visible)}
                        onChange={(e) => update('agenda', index, { is_visible: e.target.checked })}
                      />{' '}
                      Visible
                    </label>
                    <button
                      className="button small"
                      onClick={async () => {
                        await api(`/admin/agenda/${item.id}`, { method: 'PUT', body: JSON.stringify(item) });
                        await reloadForum();
                        notify('Agenda item saved.');
                      }}
                    >
                      Save item
                    </button>
                  </article>
                ))}
              </div>
            </section>
          )}

          {section === 'gallery' && (
            <section>
              <ForumPicker forum={forum} setForum={setForum} />
              <p>
                Upload gallery images directly here. The website stores the generated media path
                automatically.
              </p>
              <AwardsEditorPopup key={forum} title="Add gallery image" actionsOnly>
                <form
                  className="admin-card"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const form = e.currentTarget;
                    await api(`/admin/forums/${forum}/gallery`, {
                      method: 'POST',
                      body: JSON.stringify(Object.fromEntries(new FormData(form))),
                    });
                    form.reset();
                    await reloadForum();
                    notify('Gallery image added.');
                  }}
                >
                  <ImageUploadField
                    label="Gallery image"
                    name="image_url"
                    required
                    altText="Previous event glimpse"
                  />
                  <label>
                    Alt text
                    <input name="image_alt" required />
                  </label>
                  <label>
                    Event year
                    <input
                      name="event_year"
                      type="number"
                      min="2000"
                      max="2100"
                      defaultValue={new Date().getFullYear()}
                      required
                    />
                  </label>
                  <label>
                    Target URL
                    <input
                      name="target_url"
                      key={forum}
                      defaultValue={
                        forum === 'south'
                          ? '/previous-edition-highlights-south/'
                          : '/previous-edition-highlights/'
                      }
                    />
                  </label>
                  <button className="button small">Add image</button>
                </form>
              </AwardsEditorPopup>
              <div className="admin-list">
                {content.gallery.map((item, index) => (
                  <AwardsEditorPopup
                    key={item.id}
                    title={item.image_alt || 'Untitled'}
                    preview={<img src={item.image_url} alt={item.image_alt || 'Gallery image'} />}
                    snapshot={content}
                    restore={(original) => setContent(original)}
                    save={async () => {
                      await api(`/admin/gallery/${item.id}`, { method: 'PUT', body: JSON.stringify(item) });
                      await reloadForum();
                      notify('Changes saved.');
                    }}
                  >
                    {[
                      ['Alt text', 'image_alt'],
                      ['Event year', 'event_year', 'number'],
                      ['Target URL', 'target_url'],
                      ['Order', 'sort_order', 'number'],
                    ].map(([label, key, type]) => (
                      <Input
                        key={key}
                        label={label}
                        type={type}
                        value={item[key]}
                        onChange={(value) => update('gallery', index, { [key]: value })}
                      />
                    ))}
                    <ImageUploadField
                      label="Gallery image"
                      value={item.image_url}
                      onChange={(image_url) => update('gallery', index, { image_url })}
                      altText={item.image_alt}
                    />
                    <label className="check">
                      <input
                        type="checkbox"
                        checked={Boolean(item.is_visible)}
                        onChange={(e) => update('gallery', index, { is_visible: e.target.checked })}
                      />{' '}
                      Visible
                    </label>
                  </AwardsEditorPopup>
                ))}
              </div>
            </section>
          )}

          {section === 'highlights' && (
            <section>
              <ForumPicker forum={forum} setForum={setForum} />
              <p>
                Add videos for the selected forum and year. Clicking the cover on the public page opens the
                YouTube video in a popup.
              </p>
              <form
                className="admin-card"
                onSubmit={async (e) => {
                  e.preventDefault();
                  const form = e.currentTarget;
                  await api('/admin/highlights', {
                    method: 'POST',
                    body: JSON.stringify(Object.fromEntries(new FormData(form))),
                  });
                  form.reset();
                  setHighlights(await api('/admin/highlights'));
                  notify('Highlight video added.');
                }}
              >
                <h2>Add highlight video</h2>
                <input type="hidden" name="forum" value={forum} readOnly />
                <label>
                  Section
                  <select name="section">
                    <option value="session">Session Highlights</option>
                    <option value="event">Event Highlights</option>
                  </select>
                </label>
                <label>
                  Title
                  <input name="title" required />
                </label>
                <label>
                  Event year
                  <input
                    name="event_year"
                    type="number"
                    min="2000"
                    max="2100"
                    defaultValue={new Date().getFullYear()}
                    required
                  />
                </label>
                <ImageUploadField
                  label="Cover image"
                  name="cover_image_url"
                  required
                  altText="Video highlight cover"
                />
                <label>
                  YouTube URL
                  <input name="youtube_url" type="url" required />
                </label>
                <label>
                  Order
                  <input name="sort_order" type="number" defaultValue="0" />
                </label>
                <button className="button small">Add highlight</button>
              </form>
              <div className="admin-list">
                {highlights
                  .filter((item) => item.forum === forum)
                  .map((item) => (
                    <article className="admin-card" key={item.id}>
                      <label>
                        Section
                        <select
                          value={item.section}
                          onChange={(e) => updateHighlight(item.id, { section: e.target.value })}
                        >
                          <option value="session">Session Highlights</option>
                          <option value="event">Event Highlights</option>
                        </select>
                      </label>
                      {[
                        ['Title', 'title'],
                        ['Event year', 'event_year', 'number'],
                        ['YouTube URL', 'youtube_url', 'url'],
                        ['Order', 'sort_order', 'number'],
                      ].map(([label, key, type]) => (
                        <Input
                          key={key}
                          label={label}
                          type={type}
                          value={item[key]}
                          onChange={(value) => updateHighlight(item.id, { [key]: value })}
                        />
                      ))}
                      <ImageUploadField
                        label="Cover image"
                        value={item.cover_image_url}
                        onChange={(cover_image_url) => updateHighlight(item.id, { cover_image_url })}
                        altText={`${item.title} video cover`}
                      />
                      <label className="check">
                        <input
                          type="checkbox"
                          checked={Boolean(item.is_visible)}
                          onChange={(e) => updateHighlight(item.id, { is_visible: e.target.checked })}
                        />{' '}
                        Visible
                      </label>
                      <button
                        className="button small"
                        onClick={async () => {
                          await api(`/admin/highlights/${item.id}`, {
                            method: 'PUT',
                            body: JSON.stringify(item),
                          });
                          setHighlights(await api('/admin/highlights'));
                          notify('Highlight saved.');
                        }}
                      >
                        Save highlight
                      </button>
                    </article>
                  ))}
              </div>
            </section>
          )}

          {section === 'testimonials' && (
            <section>
              <ForumPicker forum={forum} setForum={setForum} />
              <p>Add and edit testimonials displayed on the {forum} Exhibition page.</p>
              <AwardsEditorPopup key={forum} title="Add testimonial" actionsOnly>
                <form
                  className="admin-card"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const form = e.currentTarget;
                    const body = { ...Object.fromEntries(new FormData(form)), forum };
                    await api('/admin/testimonials', { method: 'POST', body: JSON.stringify(body) });
                    form.reset();
                    setTestimonials(await api(`/admin/testimonials?forum=${forum}`));
                    notify('Testimonial added.');
                  }}
                >
                  <h2>Add testimonial</h2>
                  <label>
                    Testimonial quote
                    <textarea name="quote" required />
                  </label>
                  <label>
                    Name
                    <input name="name" required />
                  </label>
                  <label>
                    Role / company
                    <input name="role" />
                  </label>
                  <ImageUploadField label="Person photo" name="image_url" altText="Testimonial portrait" />
                  <label>
                    Order
                    <input name="sort_order" type="number" defaultValue="0" />
                  </label>
                  <button className="button small">Add testimonial</button>
                </form>
              </AwardsEditorPopup>
              <div className="admin-list">
                {testimonials.map((item, index) => (
                  <AwardsEditorPopup
                    key={item.id}
                    title={item.name || 'Untitled'}
                    preview={
                      <>
                        <img src={item.image_url} alt={item.name} />
                        <p>{item.quote}</p>
                      </>
                    }
                    snapshot={testimonials}
                    restore={(original) => setTestimonials(original)}
                    save={async () => {
                      await api(`/admin/testimonials/${item.id}`, {
                        method: 'PUT',
                        body: JSON.stringify(item),
                      });
                      setTestimonials(await api(`/admin/testimonials?forum=${forum}`));
                      notify('Changes saved.');
                    }}
                  >
                    {[
                      ['Testimonial quote', 'quote', 'textarea'],
                      ['Name', 'name'],
                      ['Role / company', 'role'],
                      ['Order', 'sort_order', 'number'],
                    ].map(([label, key, type]) => (
                      <Input
                        key={key}
                        label={label}
                        type={type}
                        value={item[key]}
                        onChange={(value) =>
                          setTestimonials(
                            testimonials.map((row, i) => (i === index ? { ...row, [key]: value } : row)),
                          )
                        }
                      />
                    ))}
                    <ImageUploadField
                      label="Person photo"
                      value={item.image_url}
                      onChange={(image_url) =>
                        setTestimonials(
                          testimonials.map((row, i) => (i === index ? { ...row, image_url } : row)),
                        )
                      }
                      altText={item.name}
                    />
                    <label className="check">
                      <input
                        type="checkbox"
                        checked={Boolean(item.is_visible)}
                        onChange={(e) =>
                          setTestimonials(
                            testimonials.map((row, i) =>
                              i === index ? { ...row, is_visible: e.target.checked } : row,
                            ),
                          )
                        }
                      />{' '}
                      Visible
                    </label>
                  </AwardsEditorPopup>
                ))}
              </div>
            </section>
          )}

          {section === 'passes' && (
            <section>
              <p>
                Prices are in paise. Complimentary links are secret, limited, and shown only once when
                created.
              </p>
              {complimentaryLink && (
                <article className="admin-card">
                  <h2>Copy this link now</h2>
                  <p>
                    This link is shown only now. Copy and store it safely. Regenerating replaces the previous
                    invitation link, but keeps issued QR passes valid.
                  </p>
                  <code>
                    {window.location.origin}
                    {complimentaryLink}
                  </code>
                  <button
                    type="button"
                    className="button small secondary"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(`${window.location.origin}${complimentaryLink}`);
                        notify('Complimentary invitation link copied. Share it privately.');
                      } catch {
                        notify('Could not copy automatically. Select and copy the link shown above.');
                      }
                    }}
                  >
                    Copy link
                  </button>
                </article>
              )}
              <AwardsEditorPopup key={forum} title="Create complimentary pass" actionsOnly>
                {complimentaryLink && (
                  <p role="status">
                    Copy the new private invitation link:{' '}
                    <code style={{ overflowWrap: 'anywhere' }}>
                      {window.location.origin}
                      {complimentaryLink}
                    </code>
                  </p>
                )}
                <form
                  className="admin-card"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (complimentaryBusy) return;
                    const form = e.currentTarget;
                    const body = JSON.stringify(Object.fromEntries(new FormData(form)));
                    setComplimentaryBusy(true);
                    try {
                      const result = await api('/admin/products', { method: 'POST', body });
                      setComplimentaryLink(result.checkoutUrl);
                      form.reset();
                      notify('Complimentary pass created. Copy the secure link now.');
                      try {
                        setProducts(await api('/admin/products'));
                      } catch {
                        notify('Pass created. Copy the link now; the list could not refresh.');
                      }
                    } catch (error) {
                      notify(error.message);
                    } finally {
                      setComplimentaryBusy(false);
                    }
                  }}
                >
                  <h2>Create complimentary pass</h2>
                  <p>
                    Create one shared company application link. Set the maximum passes per company below.
                    Passes are issued after admin approval.
                  </p>
                  <label>
                    <input name="requires_approval" type="checkbox" defaultChecked /> Require company approval
                    before issuing passes (shared link)
                  </label>
                  <label>
                    Forum
                    <select name="forum" required>
                      <option value="india">India Forum</option>
                      <option value="south">South Forum</option>
                    </select>
                  </label>
                  <label>
                    Pass name
                    <input name="name" placeholder="Exhibitor Complimentary Pass" required />
                  </label>
                  <label>
                    Unique code
                    <input name="code" placeholder="exhibitor-name-complimentary" required />
                  </label>
                  <label>
                    Description
                    <textarea name="description" />
                  </label>
                  <label>
                    People included per pass
                    <input name="member_count" type="number" min="1" defaultValue="1" />
                  </label>
                  <label>
                    Maximum passes per company
                    <input
                      name="company_pass_limit"
                      type="number"
                      min="1"
                      max="20"
                      step="1"
                      defaultValue="2"
                      required
                    />
                  </label>
                  <label>
                    Maximum redemptions
                    <input name="redemption_limit" type="number" min="1" defaultValue="162" required />
                  </label>
                  <label>
                    Link expiry
                    <input name="expires_at" type="datetime-local" required />
                  </label>
                  <label>
                    Order
                    <input name="sort_order" type="number" defaultValue="10" />
                  </label>
                  <button className="button small" disabled={role !== 'administrator' || complimentaryBusy}>
                    {complimentaryBusy ? 'Saving…' : 'Create free pass'}
                  </button>
                </form>
              </AwardsEditorPopup>
              <div className="admin-list">
                {products.map((p, index) => (
                  <AwardsEditorPopup
                    key={p.id}
                    title={p.name || 'Untitled'}
                    preview={
                      <p>
                        {p.forum} · ₹{(Number(p.sale_price_paise) / 100).toLocaleString('en-IN')} ·{' '}
                        {p.is_active ? 'Active' : 'Inactive'}
                      </p>
                    }
                    snapshot={products}
                    restore={(original) => setProducts(original)}
                    save={async () => {
                      await api(`/admin/products/${p.id}`, { method: 'PUT', body: JSON.stringify(p) });
                      setProducts(await api('/admin/products'));
                      notify('Changes saved.');
                    }}
                  >
                    {complimentaryLink && (
                      <p role="status">
                        Copy the new private invitation link:{' '}
                        <code style={{ overflowWrap: 'anywhere' }}>
                          {window.location.origin}
                          {complimentaryLink}
                        </code>
                      </p>
                    )}
                    <h3>
                      {p.forum}: {p.code}
                    </h3>
                    {p.kind === 'delegate_pass' && Number(p.sale_price_paise) === 0 && (
                      <p>
                        {p.redemption_count || 0} of {p.redemption_limit || 'unlimited'} redeemed. The secure
                        share link is intentionally not stored.
                      </p>
                    )}
                    {Number(p.sale_price_paise) === 0 &&
                      p.kind === 'delegate_pass' &&
                      role === 'administrator' && (
                        <button
                          type="button"
                          className="button small secondary"
                          disabled={complimentaryBusy}
                          onClick={async () => {
                            if (
                              !window.confirm(
                                `Generate a new invitation link for ${p.name}? Any previous invitation link will stop working. Already-issued QR passes and redemption counts will not change. Save any edited limits or expiry first.`,
                              )
                            )
                              return;
                            setComplimentaryBusy(true);
                            try {
                              const result = await api(`/admin/products/${p.id}/regenerate-link`, {
                                method: 'POST',
                              });
                              setComplimentaryLink(result.checkoutUrl);
                              notify(
                                `New invitation link generated for ${p.name}. Copy it from the top of this tab.`,
                              );
                              window.scrollTo({ top: 0, behavior: 'smooth' });
                            } catch (error) {
                              notify(error.message);
                            } finally {
                              setComplimentaryBusy(false);
                            }
                          }}
                        >
                          Regenerate invitation link
                        </button>
                      )}
                    {p.kind === 'award_fee' && (
                      <label>
                        Awards fee before GST (₹)
                        <input
                          type="number"
                          min="0.01"
                          step="0.01"
                          required
                          value={p.sale_price_paise === '' ? '' : Number(p.sale_price_paise) / 100}
                          onChange={(e) => {
                            const value = e.target.value;
                            setProducts(
                              products.map((row, i) =>
                                i === index
                                  ? {
                                      ...row,
                                      sale_price_paise: value === '' ? '' : Math.round(Number(value) * 100),
                                    }
                                  : row,
                              ),
                            );
                          }}
                        />
                        <small>
                          Enter 50000 for ₹50,000 before GST. This is the standard fee for all regular
                          applications.
                        </small>
                      </label>
                    )}
                    {[
                      ['Name', 'name'],
                      ['Description', 'description', 'textarea'],
                      ['Regular price (paise)', 'regular_price_paise', 'number'],
                      ...(p.kind === 'award_fee'
                        ? []
                        : [['Sale price (paise)', 'sale_price_paise', 'number']]),
                      ['Tax rate %', 'tax_rate', 'number'],
                      ['Included members', 'member_count', 'number'],
                      ['Inventory limit', 'inventory_limit', 'number'],
                      ['Redemption limit', 'redemption_limit', 'number'],
                      ...(p.kind === 'delegate_pass' && Number(p.sale_price_paise) === 0
                        ? [['Maximum passes per company', 'company_pass_limit', 'number']]
                        : []),
                      ['Expiry', 'expires_at', 'datetime-local'],
                      ['Order', 'sort_order', 'number'],
                    ].map(([label, key, type]) => (
                      <Input
                        key={key}
                        label={label}
                        type={type}
                        value={type === 'datetime-local' && p[key] ? String(p[key]).slice(0, 16) : p[key]}
                        onChange={(value) =>
                          setProducts(
                            products.map((row, i) => (i === index ? { ...row, [key]: value } : row)),
                          )
                        }
                      />
                    ))}
                    {p.kind === 'delegate_pass' && Number(p.sale_price_paise) === 0 && (
                      <label className="check">
                        <input
                          type="checkbox"
                          checked={Boolean(p.requires_approval)}
                          onChange={(event) =>
                            setProducts(
                              products.map((row, i) =>
                                i === index ? { ...row, requires_approval: event.target.checked } : row,
                              ),
                            )
                          }
                        />{' '}
                        Require company approval before issuing passes (future requests only; uses the company
                        limit above)
                      </label>
                    )}
                    <label className="check">
                      <input
                        type="checkbox"
                        checked={Boolean(p.is_active)}
                        onChange={(e) =>
                          setProducts(
                            products.map((row, i) =>
                              i === index ? { ...row, is_active: e.target.checked } : row,
                            ),
                          )
                        }
                      />{' '}
                      Active
                    </label>
                  </AwardsEditorPopup>
                ))}
              </div>
            </section>
          )}

          {section === 'awards' && (
            <section>
              <p>
                Click the image or a section heading to edit in a popup. Save changes in the popup, or cancel
                to discard them.
              </p>
              <AwardsEditorPopup
                title="Awards page settings"
                preview={<img src={awardsAssets(awards.content).introImageUrl} alt="Awards introduction" />}
                snapshot={awards.content}
                restore={(content) => setAwards((current) => ({ ...current, content }))}
                save={async () => {
                  await api('/admin/awards', {
                    method: 'PUT',
                    body: JSON.stringify({ content: awards.content }),
                  });
                  setAwards(await api('/admin/awards'));
                  notify('Awards page saved.');
                }}
              >
                <Input
                  label="Hero YouTube URL"
                  value={awards.content.heroYoutubeUrl}
                  onChange={(heroYoutubeUrl) =>
                    setAwards({ ...awards, content: { ...awards.content, heroYoutubeUrl } })
                  }
                />
                <ImageUploadField
                  label="Awards introduction image"
                  value={awardsAssets(awards.content).introImageUrl}
                  onChange={(introImageUrl) =>
                    setAwards({ ...awards, content: { ...awards.content, introImageUrl } })
                  }
                  altText="Retail Jeweller Business Excellence Awards gala"
                />
                <Input
                  label="Partner label"
                  value={awards.content.partnerLabel}
                  onChange={(partnerLabel) =>
                    setAwards({ ...awards, content: { ...awards.content, partnerLabel } })
                  }
                />
                <Input
                  label="Awards event year"
                  type="number"
                  value={awards.content.eventYear || 2027}
                  onChange={(eventYear) =>
                    setAwards({ ...awards, content: { ...awards.content, eventYear } })
                  }
                />
                {role === 'administrator' && (
                  <label>
                    Registration mode
                    <select
                      value={awards.content.registrationMode === 'public' ? 'public' : 'invite_only'}
                      onChange={(event) =>
                        setAwards({
                          ...awards,
                          content: { ...awards.content, registrationMode: event.target.value },
                        })
                      }
                    >
                      <option value="invite_only">Invite only</option>
                      <option value="public">Public</option>
                    </select>
                    <small>Applies to the selected awards year when you save this page.</small>
                  </label>
                )}
                <DocumentUploadField
                  label="Awards submission guidelines PDF"
                  value={awardsAssets(awards.content).guidelinesUrl}
                  onChange={(guidelinesUrl) =>
                    setAwards({ ...awards, content: { ...awards.content, guidelinesUrl } })
                  }
                />
                <small>
                  For a new annual edition, update this year, guidelines, dates, categories and fees. This
                  assigns new applications to that year and gives each subscriber company one new 50% benefit
                  for the edition. Previous applications and payments keep their original year. Review
                  subscriber expiry dates separately; changing the event year does not renew subscriptions.
                </small>
                <ImageUploadField
                  label="Partner logo"
                  value={awards.content.partnerLogoUrl}
                  onChange={(partnerLogoUrl) =>
                    setAwards({ ...awards, content: { ...awards.content, partnerLogoUrl } })
                  }
                  altText="Business Excellence Awards partner logo"
                />
              </AwardsEditorPopup>
              <div className="admin-list">
                {awards.content.accordions?.map((item, index) => (
                  <AwardsEditorPopup
                    key={`${item.key}-${index}`}
                    title={item.title || 'Untitled section'}
                    remove={async () => {
                      const content = {
                        ...awards.content,
                        accordions: awards.content.accordions.filter((_, i) => i !== index),
                      };
                      await api('/admin/awards', { method: 'PUT', body: JSON.stringify({ content }) });
                      setAwards(await api('/admin/awards'));
                      notify('Awards section removed.');
                    }}
                    snapshot={awards.content}
                    restore={(content) => setAwards((current) => ({ ...current, content }))}
                    save={async () => {
                      await api('/admin/awards', {
                        method: 'PUT',
                        body: JSON.stringify({ content: awards.content }),
                      });
                      setAwards(await api('/admin/awards'));
                      notify('Awards page saved.');
                    }}
                  >
                    <Input
                      label="Accordion title"
                      value={item.title}
                      onChange={(title) => updateAwardAccordion(index, { ...item, title })}
                    />
                    <label>
                      Content layout
                      <select
                        value={item.type}
                        onChange={(event) => {
                          const type = event.target.value;
                          updateAwardAccordion(index, {
                            key: item.key,
                            title: item.title,
                            type,
                            ...(type === 'groups'
                              ? { groups: [] }
                              : type === 'timeline'
                                ? { items: [] }
                                : type === 'ordered'
                                  ? { items: [] }
                                  : { sections: [] }),
                          });
                        }}
                      >
                        <option value="groups">Headings, descriptions and links</option>
                        <option value="timeline">Timeline cards</option>
                        <option value="ordered">Numbered list</option>
                        <option value="sections">Content sections</option>
                      </select>
                    </label>
                    <NormalAccordionEditor
                      value={item}
                      onChange={(next) => updateAwardAccordion(index, next)}
                    />
                  </AwardsEditorPopup>
                ))}
              </div>
              <button
                className="button small"
                onClick={() =>
                  setAwards({
                    ...awards,
                    content: {
                      ...awards.content,
                      accordions: [
                        ...(awards.content.accordions || []),
                        { key: `section-${Date.now()}`, title: 'New Section', type: 'groups', groups: [] },
                      ],
                    },
                  })
                }
              >
                Add accordion
              </button>{' '}
              <button
                className="button small"
                onClick={async () => {
                  await api('/admin/awards', {
                    method: 'PUT',
                    body: JSON.stringify({ content: awards.content }),
                  });
                  setAwards(await api('/admin/awards'));
                  notify('Awards page saved.');
                }}
              >
                Save awards page
              </button>
              {role === 'administrator' && <AwardInvitationAdmin />}
              <h2>Recent award registrations</h2>
              <p>
                Event year is preserved on each registration. Changing the awards year opens a new
                subscriber-benefit allowance without deleting previous entries.
              </p>
              {role === 'administrator' && <ExcelDownload kind="awards" notify={notify} />}
              {role === 'administrator' && (
                <ManualAwardForm
                  awards={awards}
                  onCreated={async () => setAwards(await api('/admin/awards'))}
                />
              )}
              <PaymentStatusFilter kind="awards" filter={awardFilter} />
              {awardFilter.rows.length ? (
                <AwardRegistrations
                  rows={awardFilter.rows}
                  applications={awards.applications || []}
                  role={role}
                  notify={notify}
                  reload={async () => setAwards(await api('/admin/awards'))}
                />
              ) : (
                !awardFilter.status && <p>No award registrations yet.</p>
              )}
            </section>
          )}

          {section === 'felicitation' && (
            <section>
              <p>
                Add the YouTube video shown as the Circle of Excellence banner. It plays automatically, muted
                and in a continuous loop without controls.
              </p>
              <article className="admin-card">
                <Input
                  label="Felicitation banner YouTube URL"
                  value={felicitation.hero_youtube_url}
                  onChange={(hero_youtube_url) => setFelicitation({ ...felicitation, hero_youtube_url })}
                />
                <small>Paste a YouTube watch, share, Shorts, live or embed URL.</small>
                <button
                  className="button small"
                  onClick={async () => {
                    await api('/admin/felicitation', {
                      method: 'PUT',
                      body: JSON.stringify(felicitation),
                    });
                    setFelicitation(await api('/admin/felicitation'));
                    notify('Felicitation video banner saved.');
                  }}
                >
                  Save video banner
                </button>
              </article>
            </section>
          )}

          {section === 'articles' && (
            <section>
              <p>Search articles quickly and open only the article you want to edit.</p>
              <div className="admin-article-toolbar">
                <label>
                  Search articles
                  <input
                    type="search"
                    value={articleSearch}
                    placeholder="Search by title, category or status"
                    onChange={(event) => setArticleSearch(event.target.value)}
                  />
                </label>
                <button
                  type="button"
                  className="button small"
                  onClick={() => setShowArticleCreate(!showArticleCreate)}
                >
                  {showArticleCreate ? 'Close new article' : 'Create new article'}
                </button>
              </div>
              {showArticleCreate && (
                <form
                  className="admin-card admin-article-create"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (articleSaving) return;
                    if (
                      !newArticleBody.replace(/<[^>]*>/g, '').trim() &&
                      !newArticleBody.includes('<iframe')
                    ) {
                      notify('Please add the article content.');
                      return;
                    }
                    const body = JSON.stringify(Object.fromEntries(new FormData(e.currentTarget)));
                    setArticleSaving(true);
                    let created = false;
                    try {
                      await api('/admin/articles', { method: 'POST', body });
                      created = true;
                      setNewArticleBody('');
                      setShowArticleCreate(false);
                      setArticleSearch('');
                      setArticles(await api('/admin/articles'));
                      notify('Draft created.');
                    } catch (error) {
                      notify(
                        created
                          ? 'Draft saved, but the list could not refresh. Refresh the page to see it.'
                          : error.message,
                      );
                    } finally {
                      setArticleSaving(false);
                    }
                  }}
                >
                  <h2>Create a new article</h2>
                  <label>
                    Title
                    <input name="title" required />
                  </label>
                  <label>
                    Slug (optional)
                    <input name="slug" placeholder="Leave blank to generate from the title" />
                  </label>
                  <label>
                    Excerpt
                    <textarea name="excerpt" />
                  </label>
                  <label>
                    Category
                    <input name="category" placeholder="For example: Industry Insights" required />
                  </label>
                  <ImageUploadField label="Featured image" name="featured_image_url" required />
                  <RichTextEditor
                    label="Article content"
                    name="body_html"
                    value={newArticleBody}
                    onChange={setNewArticleBody}
                  />
                  <button className="button small" disabled={articleSaving}>
                    {articleSaving ? 'Saving…' : 'Create draft'}
                  </button>
                </form>
              )}
              <div className="admin-article-list">
                {articles
                  .map((article, index) => ({ article, index }))
                  .filter(({ article }) => {
                    const search = articleSearch.trim().toLowerCase();
                    return (
                      !search ||
                      [article.title, article.category, article.status, article.slug]
                        .join(' ')
                        .toLowerCase()
                        .includes(search)
                    );
                  })
                  .map(({ article: a, index }) => {
                    const isEditing = editingArticleId === a.id;
                    return (
                      <article className={`admin-article-item${isEditing ? ' editing' : ''}`} key={a.id}>
                        <div className="admin-article-summary">
                          {a.featured_image_url ? (
                            <img src={a.featured_image_url} alt="" />
                          ) : (
                            <span className="admin-article-image-placeholder">No image</span>
                          )}
                          <div className="admin-article-summary-copy">
                            <h3>{a.title}</h3>
                            <p>
                              {a.category || 'Uncategorised'} <span>·</span> /blog/{a.slug}/
                            </p>
                            {a.status === 'published' && (a.publish_at || a.created_at) ? (
                              <small>
                                Published{' '}
                                {new Date(a.publish_at || a.created_at).toLocaleDateString('en-IN', {
                                  timeZone: 'Asia/Kolkata',
                                })}
                              </small>
                            ) : (
                              a.updated_at && (
                                <small>Updated {new Date(a.updated_at).toLocaleDateString('en-IN')}</small>
                              )
                            )}
                          </div>
                          <span className={`admin-status admin-status-${a.status}`}>{a.status}</span>
                          <button
                            type="button"
                            className="button small secondary"
                            onClick={() => setEditingArticleId(isEditing ? null : a.id)}
                          >
                            {isEditing ? 'Close editor' : 'Edit article'}
                          </button>
                        </div>
                        {isEditing && (
                          <div className="admin-article-editor">
                            {[
                              ['Title', 'title'],
                              ['Category', 'category'],
                              ['Excerpt', 'excerpt', 'textarea'],
                              ['SEO title', 'seo_title'],
                              ['SEO description', 'seo_description', 'textarea'],
                            ].map(([label, key, type]) => (
                              <Input
                                key={key}
                                label={label}
                                type={type}
                                value={a[key]}
                                onChange={(value) =>
                                  setArticles(
                                    articles.map((row, i) => (i === index ? { ...row, [key]: value } : row)),
                                  )
                                }
                              />
                            ))}
                            <RichTextEditor
                              label="Article content"
                              value={a.body_html}
                              onChange={(body_html) =>
                                setArticles(
                                  articles.map((row, i) => (i === index ? { ...row, body_html } : row)),
                                )
                              }
                            />
                            <ImageUploadField
                              label="Featured image"
                              value={a.featured_image_url}
                              onChange={(featured_image_url) =>
                                setArticles(
                                  articles.map((row, i) =>
                                    i === index ? { ...row, featured_image_url } : row,
                                  ),
                                )
                              }
                              altText={a.title}
                            />
                            <label>
                              Status
                              <select
                                value={a.status}
                                onChange={(e) =>
                                  setArticles(
                                    articles.map((row, i) =>
                                      i === index ? { ...row, status: e.target.value } : row,
                                    ),
                                  )
                                }
                              >
                                <option value="draft">Draft</option>
                                <option value="scheduled">Scheduled</option>
                                <option value="published">Published</option>
                                <option value="archived">Archived</option>
                              </select>
                            </label>
                            {a.status === 'published' && (
                              <label>
                                Correct publication date
                                <input
                                  type="date"
                                  value={a.corrected_publication_date || ''}
                                  onChange={(event) =>
                                    setArticles((rows) =>
                                      rows.map((row) =>
                                        row.id === a.id
                                          ? { ...row, corrected_publication_date: event.target.value }
                                          : row,
                                      ),
                                    )
                                  }
                                />
                                <small>
                                  Leave blank for normal edits. Choose the original date only if it needs
                                  correcting.
                                </small>
                              </label>
                            )}
                            <div className="admin-article-actions">
                              <button
                                type="button"
                                className="button small"
                                disabled={articleSaving}
                                onClick={async () => {
                                  if (articleSaving) return;
                                  setArticleSaving(true);
                                  let saved = false;
                                  try {
                                    await api(`/admin/articles/${a.id}`, {
                                      method: 'PUT',
                                      body: JSON.stringify(a),
                                    });
                                    saved = true;
                                    setArticles(await api('/admin/articles'));
                                    setEditingArticleId(null);
                                    notify('Article saved.');
                                  } catch (error) {
                                    notify(
                                      saved
                                        ? 'Article saved, but the list could not refresh. Refresh the page to see it.'
                                        : error.message,
                                    );
                                  } finally {
                                    setArticleSaving(false);
                                  }
                                }}
                              >
                                {articleSaving ? 'Saving…' : 'Save article'}
                              </button>
                              {a.status === 'published' && (
                                <a
                                  className="button small secondary"
                                  href={`/blog/${a.slug}/`}
                                  target="_blank"
                                  rel="noreferrer"
                                >
                                  View article
                                </a>
                              )}
                            </div>
                          </div>
                        )}
                      </article>
                    );
                  })}
              </div>
            </section>
          )}

          {section === 'media' && (
            <section>
              <form className="admin-card media-form" onSubmit={uploadMedia}>
                <label>
                  Image or PDF
                  <input
                    type="file"
                    name="file"
                    accept="image/jpeg,image/png,image/webp,application/pdf,.pdf"
                    required
                  />
                </label>
                <label>
                  Description / alt text
                  <input name="alt_text" required />
                </label>
                <label>
                  Source URL
                  <input name="source_url" type="url" />
                </label>
                <label>
                  Source page
                  <input name="source_page" />
                </label>
                <button className="button small">Upload</button>
              </form>
              <div className="media-list">
                {media.map((item) => (
                  <div key={item.id}>
                    {item.mime_type === 'application/pdf' ? (
                      <a
                        className="media-document"
                        href={`/media/${item.storage_key}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <b>PDF</b>
                        <small>{item.file_name}</small>
                      </a>
                    ) : (
                      <img src={`/media/${item.storage_key}`} alt={item.alt_text} />
                    )}
                    <span>{item.alt_text}</span>
                    <code>/media/{item.storage_key}</code>
                    <button
                      type="button"
                      className="button small secondary"
                      onClick={async () => {
                        await navigator.clipboard.writeText(`/media/${item.storage_key}`);
                        notify('Media link copied.');
                      }}
                    >
                      Copy link
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}
          {section === 'submissions' && (
            <section>
              <a className="button small" href="/api/admin/submissions.csv">
                Export CSV
              </a>
              {submissions.length ? (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Form</th>
                        <th>Payload</th>
                      </tr>
                    </thead>
                    <tbody>
                      {submissions.map((row) => (
                        <tr key={row.id}>
                          <td>{new Date(row.created_at).toLocaleString()}</td>
                          <td>{row.form_key}</td>
                          <td>
                            <code>
                              {typeof row.payload === 'string' ? row.payload : JSON.stringify(row.payload)}
                            </code>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p>No submissions.</p>
              )}
            </section>
          )}
        </Suspense>
      </section>
    </main>
  );
}
