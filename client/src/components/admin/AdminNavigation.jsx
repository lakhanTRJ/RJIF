import { useState } from 'react';
import { Link } from 'react-router-dom';
import { adminRouteGroups, adminRoutes } from './adminRoutes.js';

export default function AdminNavigation({ role, section, onLogout, eventOperationsEnabled = false }) {
  const [search, setSearch] = useState(''),
    [mobileOpen, setMobileOpen] = useState(false);
  const groups =
    role === 'event_staff'
      ? [{ label: 'Event operations', items: adminRoutes.filter(([slug]) => slug === 'check-in') }]
      : role === 'article_publisher'
        ? [
            {
              label: 'Article publishing',
              items: adminRoutes.filter(([slug]) => ['articles', 'media'].includes(slug)),
            },
          ]
        : adminRouteGroups.map((group) => ({
            ...group,
            items: group.items.filter(
              ([slug]) =>
                !['team-accounts', 'magazine-subscribers'].includes(slug) || role === 'administrator',
            ),
          }));

  return (
    <aside className="admin-nav">
      <div className="admin-brand">
        <span>RJ</span>
        <div>
          <b>Forum Admin</b>
          <small>Website management</small>
        </div>
      </div>
      <button
        className="admin-menu-toggle"
        aria-expanded={mobileOpen}
        aria-controls="admin-navigation"
        onClick={() => setMobileOpen(!mobileOpen)}
      >
        {mobileOpen ? 'Close menu' : 'Menu'}
      </button>
      <div id="admin-navigation" className={`admin-navigation-body ${mobileOpen ? 'is-open' : ''}`}>
        <label className="admin-nav-search">
          Find a section
          <input
            type="search"
            placeholder="Search menu..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <nav aria-label="Administration">
          {groups
            .map((group) => ({
              ...group,
              items: group.items.filter(
                ([slug, label]) =>
                  (slug !== 'event-operations' || (role === 'administrator' && eventOperationsEnabled)) &&
                  `${label} ${group.label}`.toLowerCase().includes(search.toLowerCase()),
              ),
            }))
            .filter((group) => group.items.length)
            .map((group) => (
              <details
                className="admin-nav-group"
                key={`${group.label}-${section}-${Boolean(search)}`}
                open={Boolean(search) || group.items.some(([slug]) => slug === section)}
              >
                <summary>{group.label}</summary>
                {group.items.map(([slug, label, description]) => (
                  <Link
                    key={slug}
                    className={section === slug ? 'active' : ''}
                    aria-current={section === slug ? 'page' : undefined}
                    title={description}
                    to={`/admin/${slug}`}
                    onClick={() => setMobileOpen(false)}
                  >
                    <span>{label}</span>
                  </Link>
                ))}
              </details>
            ))}
          {search &&
            !groups.some((group) =>
              group.items.some(([, label]) =>
                `${label} ${group.label}`.toLowerCase().includes(search.toLowerCase()),
              ),
            ) && <p className="admin-nav-empty">No sections found.</p>}
        </nav>
      </div>
      <div className="admin-nav-footer">
        <a href="/" target="_blank" rel="noreferrer">
          View website ↗
        </a>
        <button onClick={onLogout}>Log out</button>
      </div>
    </aside>
  );
}
