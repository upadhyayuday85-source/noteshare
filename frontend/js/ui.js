// NoteShare UI micro-interactions (OTP-style): animated inputs, password
// toggle, error shake, success tick, button ripple/morph, page transitions.
// Purely visual: it never touches IDs, form data or the API. It hooks the
// existing pages by watching the .message box and button disabled state.
(function () {
  'use strict';
  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var TICK_SVG =
    '<svg viewBox="0 0 52 52" aria-hidden="true">' +
    '<circle cx="26" cy="26" r="24" fill="none"/>' +
    '<path fill="none" d="M14 27l8 8 16-17"/></svg>';
  var EYE_SVG =
    '<svg class="eye-open" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">' +
    '<path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z"/><circle cx="12" cy="12" r="3"/></svg>' +
    '<svg class="eye-closed" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">' +
    '<path d="M3 3l18 18"/><path d="M10.6 5.2A11.5 11.5 0 0 1 12 5c7 0 11 7 11 7a17.6 17.6 0 0 1-3.2 3.7M6.6 6.9C3.1 8.8 1 12 1 12s4 7 11 7c1.5 0 2.9-.3 4.1-.8"/></svg>';

  function isValidField(input) {
    var v = (input.value || '').trim();
    if (!v) return false;
    if (input.type === 'email') return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
    if (input.type === 'password') return input.value.length >= 8 || input.id === 'password' && location.pathname.indexOf('login') > -1;
    if (input.type === 'file') return input.files && input.files.length > 0;
    return v.length > 0;
  }

  // Wrap form fields so a tick / password toggle can sit inside the box,
  // like the animated OTP boxes. IDs and values are untouched.
  function enhanceField(input) {
    if (input.dataset.uiEnhanced) return;
    input.dataset.uiEnhanced = '1';
    if (!input.closest('form') && !input.closest('.reply-form')) return;

    var wrap = document.createElement('div');
    wrap.className = 'field-wrap';
    input.parentNode.insertBefore(wrap, input);
    wrap.appendChild(input);

    var tick = document.createElement('span');
    tick.className = 'field-tick';
    tick.innerHTML = TICK_SVG;
    wrap.appendChild(tick);

    if (input.type === 'password') {
      wrap.classList.add('has-toggle');
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'password-toggle';
      btn.innerHTML = EYE_SVG;
      btn.setAttribute('aria-label', 'Show password');
      btn.addEventListener('click', function () {
        var show = input.type === 'password';
        input.type = show ? 'text' : 'password';
        btn.classList.toggle('is-showing', show);
        btn.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
        input.focus();
      });
      wrap.appendChild(btn);
    }
    refreshField(input);
  }

  function refreshField(input) {
    var wrap = input.closest('.field-wrap');
    if (wrap) wrap.classList.toggle('is-valid', isValidField(input));
    input.classList.remove('is-invalid');
  }

  function shake(el) {
    if (!el || reduced) return;
    el.classList.remove('shake');
    void el.offsetWidth; // restart the animation
    el.classList.add('shake'); // class stays; re-adding restarts it
  }

  function enhanceAll(root) {
    (root || document).querySelectorAll(
      'form input, form textarea, .reply-form input'
    ).forEach(enhanceField);
    (root || document).querySelectorAll('button').forEach(function (b) {
      if (!b.dataset.uiLabel) b.dataset.uiLabel = b.textContent.trim();
    });
  }

  // Typing pulse + valid tick + label highlight (delegated, covers
  // dynamically created reply inputs too).
  document.addEventListener('input', function (e) {
    var input = e.target;
    if (!input.matches || !input.matches('input, textarea, select')) return;
    refreshField(input);
    if (!reduced) {
      input.classList.remove('is-typing');
      void input.offsetWidth;
      input.classList.add('is-typing');
    }
  });
  document.addEventListener('focusin', function (e) {
    var id = e.target.id;
    if (id) {
      var label = document.querySelector('label[for="' + id + '"]');
      if (label) label.classList.add('label-active');
    }
  });
  document.addEventListener('focusout', function (e) {
    var id = e.target.id;
    if (id) {
      var label = document.querySelector('label[for="' + id + '"]');
      if (label) label.classList.remove('label-active');
    }
  });

  // Native validation failed: shake the offending box, OTP-style.
  document.addEventListener('invalid', function (e) {
    e.target.classList.add('is-invalid');
    shake(e.target.closest('.field-wrap') || e.target);
  }, true);

  // Button ripple from the exact tap point.
  document.addEventListener('pointerdown', function (e) {
    if (reduced) return;
    var btn = e.target.closest('button, .view-btn');
    if (!btn || btn.disabled || btn.classList.contains('password-toggle')) return;
    var rect = btn.getBoundingClientRect();
    var ripple = document.createElement('span');
    ripple.className = 'ripple';
    var size = Math.max(rect.width, rect.height) * 2;
    ripple.style.width = ripple.style.height = size + 'px';
    ripple.style.left = (e.clientX - rect.left - size / 2) + 'px';
    ripple.style.top = (e.clientY - rect.top - size / 2) + 'px';
    btn.appendChild(ripple);
    setTimeout(function () { ripple.remove(); }, 650);
  });

  // Watch .message boxes: error -> shake, success -> drawn tick +
  // submit button morphs into a teal circle with a tick.
  function watchMessage(box) {
    if (box.dataset.uiWatched) return;
    box.dataset.uiWatched = '1';
    new MutationObserver(function () {
      var form = box.closest('form') ||
        document.querySelector('form');
      if (box.classList.contains('error')) {
        shake(form ? form.closest('.card') || form : box);
        var btn = form && form.querySelector('button[type="submit"]');
        if (btn) {
          btn.classList.add('btn-error');
          setTimeout(function () { btn.classList.remove('btn-error'); }, 700);
        }
      } else if (box.classList.contains('success')) {
        if (!box.querySelector('.success-tick')) {
          var tick = document.createElement('span');
          tick.className = 'success-tick';
          tick.innerHTML = TICK_SVG;
          box.prepend(tick);
        }
        var submit = form && form.querySelector('button[type="submit"]');
        if (submit) {
          // Let the page script finish resetting the button first.
          setTimeout(function () {
            submit.classList.remove('is-loading');
            submit.classList.add('btn-success');
            submit.innerHTML = '<span class="success-tick in-btn">' + TICK_SVG + '</span>';
          }, 40);
        }
      }
    }).observe(box, { attributes: true, attributeFilter: ['class'] });
  }

  // Button morph while loading: shrink to a pill with spinner, then back.
  function watchButtons() {
    new MutationObserver(function (records) {
      records.forEach(function (r) {
        var btn = r.target;
        if (btn.disabled) {
          btn.classList.add('is-loading');
          // Only relabel buttons the page script left unchanged.
          if (btn.textContent.trim() === btn.dataset.uiLabel) {
            btn.dataset.uiRelabelled = '1';
            btn.textContent = 'Please wait...';
          }
        } else {
          btn.classList.remove('is-loading');
          if (btn.dataset.uiRelabelled && !btn.classList.contains('btn-success')) {
            btn.textContent = btn.dataset.uiLabel;
            delete btn.dataset.uiRelabelled;
          }
        }
      });
    }).observe(document.body, {
      attributes: true, attributeFilter: ['disabled'], subtree: true
    });
  }

  // Enhance anything rendered later (note cards, doubt/reply forms).
  function watchDom() {
    new MutationObserver(function (records) {
      records.forEach(function (r) {
        r.addedNodes.forEach(function (node) {
          if (node.nodeType !== 1) return;
          if (node.matches && node.matches('input, textarea')) enhanceField(node);
          if (node.querySelectorAll) enhanceAll(node);
          if (node.classList && node.classList.contains('message')) watchMessage(node);
        });
      });
    }).observe(document.body, { childList: true, subtree: true });
  }

  // Smooth page transition: fade/slide out before following in-app links.
  document.addEventListener('click', function (e) {
    if (reduced || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var link = e.target.closest('a[href]');
    if (!link || link.target === '_blank') return;
    var url;
    try { url = new URL(link.href); } catch (err) { return; }
    if (url.origin !== location.origin) return;
    if (!/\.html$/.test(url.pathname)) return;
    if (url.pathname === location.pathname && !url.search) return;
    e.preventDefault();
    document.body.classList.add('page-leaving');
    setTimeout(function () { window.location.href = link.href; }, 200);
  });

  enhanceAll(document);
  document.querySelectorAll('.message').forEach(watchMessage);
  watchButtons();
  watchDom();
  requestAnimationFrame(function () {
    document.body.classList.add('page-entered');
  });
})();
