import React from 'react';

import { Link, useLocation } from 'react-router-dom';

import { useUser } from '../contexts/UserContext';



// Super Admin only nav items (daleaicrm@gmail.com)

const superAdminItems = [

  {

    path: '/super-admin',

    label: 'Global Overview',

    icon: (

      <svg width="18" height="18" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">

        <path strokeLinecap="round" strokeLinejoin="round" d="M3.055 11H5a2 2 0 012 2v1a2 2 0 002 2 2 2 0 012 2v2.945M8 3.935V5.5A2.5 2.5 0 0010.5 8h.5a2 2 0 012 2 2 2 0 104 0 2 2 0 012-2h1.064M15 20.488V18a2 2 0 012-2h3.064M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />

      </svg>

    ),

  },

  {

    id: 'tour-tenant-management',

    path: '/super-admin/companies',

    label: 'All Companies',

    icon: (

      <svg width="18" height="18" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">

        <path strokeLinecap="round" strokeLinejoin="round" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />

      </svg>

    ),

  },

  {

    path: '/super-admin/forecasting',

    label: 'Global Forecasting',

    icon: (

      <svg width="18" height="18" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">

        <path strokeLinecap="round" strokeLinejoin="round" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />

      </svg>

    ),

  },

  {

    path: '/super-admin/lead-sources',

    label: 'Lead Source Usage',

    icon: (

      <svg width="18" height="18" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">

        <path strokeLinecap="round" strokeLinejoin="round" d="M13 10V3L4 14h7v7l9-11h-7z" />

      </svg>

    ),

  },

  {

    id: 'tour-global-settings',

    path: '/super-admin/community',

    label: 'Community Admin',

    icon: (

      <svg width="18" height="18" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">

        <path strokeLinecap="round" strokeLinejoin="round" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />

      </svg>

    ),

  },

];



const navItems = [

  {

    path: '/inbox',

    label: 'Global Inbox',

    roles: ['Sales Rep', 'Sales', 'Team Lead', 'Manager', 'Owner / Admin', 'Sales Admin'],

    icon: (

      <svg width="18" height="18" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">

        <path strokeLinecap="round" strokeLinejoin="round" d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-3 3v-3z"/>

      </svg>

    ),

  },

  {

    path: '/today',

    label: "Today's Tasks",

    roles: ['Sales Rep', 'Sales', 'Team Lead', 'Manager'],

    icon: (

      <svg width="18" height="18" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">

        <path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"/>

      </svg>

    ),

  },

  {

    path: '/leads',

    label: 'Leads Pipeline',

    roles: ['Sales Rep', 'Sales', 'Team Lead', 'Manager'],

    icon: (

      <svg width="18" height="18" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">

        <path strokeLinecap="round" strokeLinejoin="round" d="M3 3h6v6H3zM15 3h6v6h-6zM3 15h6v6H3zM15 15h6v6h-6z"/>

      </svg>

    ),

  },

  {

    path: '/intelligence',

    label: 'Intelligence OS',

    roles: ['Sales Rep', 'Sales', 'Team Lead', 'Manager', 'Owner / Admin', 'Sales Admin'],

    icon: (

      <svg width="18" height="18" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">

        <path strokeLinecap="round" strokeLinejoin="round" d="M13 10V3L4 14h7v7l9-11h-7z" />

      </svg>

    ),

  },

  {

    path: '/pulse',

    label: 'My Pulse',

    roles: ['Sales Rep', 'Sales', 'Team Lead', 'Manager'],

    icon: (

      <svg width="18" height="18" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">

        <path strokeLinecap="round" strokeLinejoin="round" d="M3 13h2l2-6 3 12 3-8 2 4h3"/>

      </svg>

    ),

  },

  {

    path: '/',

    label: 'Dashboard',

    roles: ['Team Lead', 'Manager'],

    icon: (

      <svg width="18" height="18" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">

        <path strokeLinecap="round" strokeLinejoin="round" d="M11 3.055A9.001 9.001 0 1020.945 13H11V3.055z" />

        <path strokeLinecap="round" strokeLinejoin="round" d="M20.488 9H15V3.512A9.025 9.025 0 0120.488 9z" />

      </svg>

    ),

  },

  {

    path: '/kanban',

    label: 'Kanban',

    roles: ['Sales Rep', 'Sales', 'Team Lead', 'Manager', 'Owner / Admin', 'Sales Admin'],

    icon: (

      <svg width="18" height="18" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">

        <path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2"/>

      </svg>

    ),

  },

  {

    path: '/coach',

    label: 'Call Coach',

    roles: ['Sales Rep', 'Sales', 'Team Lead', 'Manager', 'Owner / Admin', 'Sales Admin'],

    icon: (

      <svg width="18" height="18" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">

        <path strokeLinecap="round" strokeLinejoin="round" d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z"/>

      </svg>

    ),

  },

  {

    path: '/calendar',

    label: 'Calendar',

    roles: ['Sales Rep', 'Sales', 'Team Lead', 'Manager', 'Owner / Admin', 'Sales Admin'],

    icon: (

      <svg width="18" height="18" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">

        <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 2m6-2a9 9 0 11-18 0 9 9 0 0118 0z"/>

      </svg>

    ),

  },

  {

    path: '/forecast',

    label: 'Forecast',

    roles: ['Owner / Admin', 'Sales Admin'],

    icon: (

      <svg width="18" height="18" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">

        <path strokeLinecap="round" strokeLinejoin="round" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"/>

      </svg>

    ),

  },

  {

    id: 'tour-automation-rules',

    path: '/sources',

    label: 'Lead Sources',

    roles: ['Owner / Admin', 'Sales Admin'],

    icon: (

      <svg width="18" height="18" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">

        <path strokeLinecap="round" strokeLinejoin="round" d="M13 10V3L4 14h7v7l9-11h-7z"/>

      </svg>

    ),

  },

  {

    path: '/data-quality',

    label: 'Data Quality & Rejected',

    roles: ['Team Lead', 'Manager', 'Owner / Admin', 'Sales Admin'],

    icon: (

      <svg width="18" height="18" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">

        <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/>

      </svg>

    ),

  },

  {

    path: '/database-analytics',

    label: 'DB & Query Analytics',

    roles: ['Owner / Admin', 'Sales Admin'],

    icon: (

      <svg width="18" height="18" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">

        <path strokeLinecap="round" strokeLinejoin="round" d="M4 7v10c0 2.21 3.582 4 8 4s8-1.79 8-4V7M4 7c0 2.21 3.582 4 8 4s8-1.79 8-4M4 7c0-2.21 3.582-4 8-4s8 1.79 8 4m0 5c0 2.21-3.582 4-8 4s-8-1.79-8-4"/>

      </svg>

    ),

  },



  {

    path: '/team-mgmt',

    label: 'Team Mgmt',

    roles: ['Owner / Admin', 'Sales Admin'],

    icon: (

      <svg width="18" height="18" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">

        <path strokeLinecap="round" strokeLinejoin="round" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />

      </svg>

    ),

  },

  {

    path: '/org-settings',

    label: 'Org Setup',

    roles: ['Owner / Admin', 'Sales Admin'],

    icon: (

      <svg width="18" height="18" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">

        <path strokeLinecap="round" strokeLinejoin="round" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />

      </svg>

    ),

  },

  {

    path: '/team-reports',

    label: 'Team Reports',

    roles: ['Sales Rep', 'Sales', 'Team Lead', 'Manager', 'Owner / Admin', 'Sales Admin'],

    icon: (

      <svg width="18" height="18" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">

        <path strokeLinecap="round" strokeLinejoin="round" d="M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />

      </svg>

    ),

  },

  {

    path: '/settings',

    label: 'Account Settings',

    roles: ['Sales Rep', 'Sales', 'Team Lead', 'Manager', 'Owner / Admin', 'Sales Admin'],

    icon: (

      <svg width="18" height="18" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">

        <path strokeLinecap="round" strokeLinejoin="round" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"/>

      </svg>

    ),

  },

  {

    path: '/help',

    label: 'Help & Support',

    roles: ['Sales Rep', 'Sales', 'Team Lead', 'Manager', 'Owner / Admin', 'Sales Admin'],

    icon: (

      <svg width="18" height="18" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">

        <path strokeLinecap="round" strokeLinejoin="round" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />

      </svg>

    ),

  },

  {

    path: '/billing',

    label: 'Billing & Plans',

    roles: ['Owner / Admin', 'Sales Admin'],

    icon: (

      <svg width="18" height="18" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">

        <path strokeLinecap="round" strokeLinejoin="round" d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" />

      </svg>

    ),

  },

  {

    path: '/community',

    label: 'Community',

    roles: ['Sales Rep', 'Sales', 'Team Lead', 'Manager', 'Owner / Admin', 'Sales Admin'],

    icon: (

      <svg width="18" height="18" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">

        <path strokeLinecap="round" strokeLinejoin="round" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />

      </svg>

    ),

  },

  {

    path: '/community-forums',

    label: 'Forums & QA',

    roles: ['Sales Rep', 'Sales', 'Team Lead', 'Manager', 'Owner / Admin', 'Sales Admin'],

    icon: (

      <svg width="18" height="18" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">

        <path strokeLinecap="round" strokeLinejoin="round" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />

      </svg>

    ),

  },

  {

    path: '/whatsapp-simulator',

    label: 'WhatsApp AI Lab',

    roles: ['Sales Rep', 'Sales', 'Team Lead', 'Manager', 'Owner / Admin', 'Sales Admin'],

    icon: (

      <svg width="18" height="18" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">

        <path strokeLinecap="round" strokeLinejoin="round" d="M12 18h.01M8 21h8a2 2 0 002-2V5a2 2 0 00-2-2H8a2 2 0 00-2 2v14a2 2 0 002 2z" />

      </svg>

    ),

  },

];





const Sidebar = () => {

  const location = useLocation();

  const { profile, logout } = useUser();

  if (!profile) return null;



  const isSuperAdmin = profile?.isSuperAdmin;



  return (

    <aside className="sidebar glass" style={{ borderRight: '1px solid var(--border)' }}>

      {/* Logo */}

      <div style={{ padding: '24px 20px 20px' }}>

        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>

          <div style={{

            width: 42, height: 42, borderRadius: 12,

            background: 'linear-gradient(135deg, #4F46E5, #06B6D4)',

            display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,

            boxShadow: '0 4px 16px rgba(79, 70, 229, 0.45)',

            transform: 'rotate(-2deg)'

          }}>

            <svg width="22" height="22" fill="none" viewBox="0 0 24 24">

              <path d="M12 2L3 7v10l9 5 9-5V7L12 2z" fill="white" opacity="0.95"/>

            </svg>

          </div>

          <div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <div style={{ fontSize: 19, fontWeight: 800, color: 'var(--text)', letterSpacing: '-0.03em', lineHeight: 1 }}>
                DaleIQ
              </div>
              <span style={{
                fontSize: 9, fontWeight: 800, padding: '2px 6px', borderRadius: 6,
                background: 'rgba(99, 102, 241, 0.15)', color: '#818CF8', border: '1px solid rgba(99, 102, 241, 0.3)',
                letterSpacing: '0.04em'
              }}>
                v2.0
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginTop: 4 }}>
              <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#10B981', boxShadow: '0 0 8px #10B981', display: 'inline-block' }} />
              <div style={{ fontSize: 10, color: 'var(--text-muted)', fontWeight: 600, letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                AI Active
              </div>
            </div>

          </div>

        </div>

      </div>



      {/* Navigation */}

      <nav style={{ flex: 1, padding: '12px 0', overflowY: 'auto' }} className="custom-scroll">

        {/* Super Admin Section */}

        {isSuperAdmin && (

          <>

            <div style={{ padding: '4px 16px 8px', fontSize: 10, fontWeight: 700, color: '#7C3AED', textTransform: 'uppercase', letterSpacing: '0.08em' }}>

              DaleCRM Admin

            </div>

            {superAdminItems.map(item => {

              const isActive = item.path === '/super-admin'

                ? location.pathname === '/super-admin'

                : location.pathname.startsWith(item.path);

              return (

                <Link

                  key={item.path}

                  id={item.id}

                  to={item.path}

                  className={`sidebar-link ${isActive ? 'active' : ''}`}

                  style={isActive ? {} : { color: '#7C3AED' }}

                >

                  <span style={{ flexShrink: 0, color: isActive ? 'white' : '#7C3AED', transition: 'color 0.2s ease' }}>

                    {item.icon}

                  </span>

                  <span style={{ fontWeight: isActive ? 600 : 500 }}>{item.label}</span>

                </Link>

              );

            })}

            <div style={{ borderTop: '1px solid var(--border)', margin: '8px 12px' }} />

            <div style={{ padding: '4px 16px 8px', fontSize: 10, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>

              Company View

            </div>

          </>

        )}



        {/* Standard nav items filtered by role */}

        {navItems.filter(item => {

          const userRole = profile?.role || 'Sales Rep';

          return !item.roles || item.roles.includes(userRole) || isSuperAdmin;

        }).map(item => {

          const isActive = item.path === '/'

            ? location.pathname === '/'

            : location.pathname.startsWith(item.path);

          return (

            <Link

              key={item.path}

              id={item.id}

              to={item.path}

              className={`sidebar-link ${isActive ? 'active' : ''}`}

            >

              <span style={{ 

                flexShrink: 0, 

                color: isActive ? 'white' : 'var(--text-muted)',

                transition: 'color 0.2s ease' 

              }}>

                {item.icon}

              </span>

              <span style={{ fontWeight: isActive ? 600 : 500 }}>{item.label}</span>

            </Link>

          );

        })}

      </nav>



      {/* User profile at bottom */}

      <div style={{ padding: '14px 12px', borderTop: '1px solid var(--border)' }}>

        <div style={{

          display: 'flex', alignItems: 'center', gap: 10,

          padding: '10px 12px', borderRadius: 12, cursor: 'pointer',

          transition: 'all 0.2s ease',

          background: 'rgba(255, 255, 255, 0.03)',

          border: '1px solid var(--border-subtle)'

        }}

          onMouseEnter={e => {

            e.currentTarget.style.background = 'rgba(255, 255, 255, 0.06)';

            e.currentTarget.style.borderColor = 'rgba(99, 102, 241, 0.3)';

            e.currentTarget.style.boxShadow = '0 4px 16px rgba(0, 0, 0, 0.2)';

          }}

          onMouseLeave={e => {

            e.currentTarget.style.background = 'rgba(255, 255, 255, 0.03)';

            e.currentTarget.style.borderColor = 'var(--border-subtle)';

            e.currentTarget.style.boxShadow = 'none';

          }}

        >

          <div style={{

            width: 36, height: 36, borderRadius: 10,

            background: 'linear-gradient(135deg, #4F46E5, #6366F1)',

            display: 'flex', alignItems: 'center', justifyContent: 'center',

            fontSize: 14, fontWeight: 700, color: 'white', flexShrink: 0,

            boxShadow: '0 2px 10px rgba(79, 70, 229, 0.4)',

            border: '1px solid rgba(255, 255, 255, 0.2)'

          }}>

            {profile.initials || profile.name?.[0]}

          </div>

          <div style={{ flex: 1, overflow: 'hidden' }}>

            <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>

              {profile.name}

            </div>

            <div style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>

              {profile.role.includes('Sales') ? 'Sales' : profile.role.includes('Manager') || profile.role === 'Team Lead' ? 'Manager' : profile.role.includes('Admin') ? 'Admin' : profile.role}

            </div>

          </div>

          <button

            onClick={logout}

            title="Sign out"

            style={{

              background: 'none', border: 'none', cursor: 'pointer',

              color: 'var(--text-muted)', padding: 6, borderRadius: 8,

              display: 'flex', alignItems: 'center', justifyContent: 'center',

              transition: 'all 0.2s ease',

            }}

            onMouseEnter={e => {

              e.currentTarget.style.color = '#EF4444';

              e.currentTarget.style.background = 'rgba(239, 68, 68, 0.1)';

            }}

            onMouseLeave={e => {

              e.currentTarget.style.color = 'var(--text-muted)';

              e.currentTarget.style.background = 'none';

            }}

          >

            <svg width="18" height="18" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">

              <path strokeLinecap="round" strokeLinejoin="round" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"/>

            </svg>

          </button>

        </div>

      </div>

    </aside>

  );

};



export default Sidebar;

