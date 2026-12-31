(function () {
  'use strict';
  var $ = function (selector, root) { return (root || document).querySelector(selector); };
  var $$ = function (selector, root) { return Array.prototype.slice.call((root || document).querySelectorAll(selector)); };
  var toastTimer;
  var modalReturnFocus = Object.create(null);
  function toast(message) {
    var el = $('#toast');
    el.textContent = message;
    el.classList.add('show');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () { el.classList.remove('show'); }, 2800);
  }

  // Smooth-scroll navigation with compact active state.
  $$('.main-nav .nav-link').forEach(function (link) {
    link.addEventListener('click', function () {
      $$('.main-nav .nav-link').forEach(function (item) { item.classList.remove('active'); });
      link.classList.add('active');
    });
  });


  // Modals: only open after explicit user action; close by button, backdrop, or Escape.
  function openModal(id, returnFocusTo) {
    var modal = document.getElementById(id);
    if (!modal) return;
    if (returnFocusTo) modalReturnFocus[id] = returnFocusTo;
    var globeSession = null;
    if (id === 'globeModal') {
      globeSessionToken += 1;
      globeSession = globeSessionToken;
    }
    modal.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    if (id === 'profileModal') window.dispatchEvent(new CustomEvent('makii:profile-open'));
    if (id === 'globeModal') {
      closeProjectChoice();
      activeWorldProject = null;
      $$('.world-project').forEach(function (button) {
        button.classList.remove('selected');
        updateProjectCountryUI(button, null);
      });
      if ($('#sceneCountry')) $('#sceneCountry').textContent = 'SIN PAÍS SELECCIONADO';
      if ($('#sceneCoordinates')) $('#sceneCoordinates').textContent = '—';
      if ($('#worldCountryValue')) $('#worldCountryValue').textContent = 'Sin seleccionar';
      if ($('#worldOpenProject')) $('#worldOpenProject').disabled = true;
    }
    var close = $('.modal-close', modal);
    if (close) close.focus();
    else if (id === 'globeModal') {
      // The Globe Mode close X was removed from the navigation feed; move initial
      // keyboard focus to the overview control instead of a non-existent close button.
      var firstGlobeControl = $('[data-globe-action="world"]', modal);
      if (firstGlobeControl) firstGlobeControl.focus();
    }
    if (id === 'globeModal' && window.MakiiEarth3D && typeof window.MakiiEarth3D.onOpen === 'function') {
      window.MakiiEarth3D.onOpen();
    }
    if (id === 'globeModal') {
      // Load the world political borders on first entry so every country is outlined
      // even before the visitor selects a project. The result is cached for later opens.
      loadCountryBoundaries().then(function (features) {
        // A request may finish after the visitor has already left Globe Mode.
        // Do not run the expensive GeoJSON-to-canvas texture pass for a hidden scene.
        if (globeSession !== globeSessionToken || modal.classList.contains('hidden')) return;
        if (window.MakiiEarth3D && typeof window.MakiiEarth3D.setCountryBoundaries === 'function') {
          window.MakiiEarth3D.setCountryBoundaries(features);
        }
      }).catch(function (error) {
        console.warn('[Makii Project World] No se pudieron cargar los límites mundiales.', error);
      });
    }
    if (id === 'globeModal' && window.MakiiLiveReaction && typeof window.MakiiLiveReaction.onOpen === 'function') {
      window.MakiiLiveReaction.onOpen();
    }
  }
  function closeModal(id) {
    var modal = document.getElementById(id);
    if (id === 'globeModal') {
      // Invalidate all GeoJSON callbacks first, then hide the modal before
      // broadcasting teardown so no close listener can restart hidden work.
      globeSessionToken += 1;
      if (modal) modal.classList.add('hidden');
      if (typeof stopProjectSlideshow === 'function') stopProjectSlideshow(true);
      closeProjectChoice();
      activeWorldProject = null;
      window.dispatchEvent(new CustomEvent('makii:projector-close'));
      if (window.MakiiEarth3D && typeof window.MakiiEarth3D.onClose === 'function') {
        window.MakiiEarth3D.onClose();
      }
      if (window.MakiiLiveReaction && typeof window.MakiiLiveReaction.onClose === 'function') {
        window.MakiiLiveReaction.onClose();
      }
    } else if (modal) {
      modal.classList.add('hidden');
    }
    var returnTrigger = modalReturnFocus[id];
    if (returnTrigger && document.contains(returnTrigger) && typeof returnTrigger.focus === 'function') {
      returnTrigger.focus();
    }
    delete modalReturnFocus[id];
    var paymentPage = $('#paymentMethodsPage');
    var contactsPage = $('#contacto');
    var settingsPage = $('#userSettingsPage');
    var reviewsPage = $('#reviewsPage');
    var profileRatingsPage = $('#profileRatingsPage');
    var giftCardsPage = $('#giftCardsPage');
    var developerPage = $('#developerProfilePage');
    var cardSetupPage = $('#cardSetupPage');
    var noFullScreenPageOpen = (!paymentPage || paymentPage.classList.contains('hidden')) &&
      (!contactsPage || contactsPage.classList.contains('hidden')) &&
      (!reviewsPage || reviewsPage.classList.contains('hidden')) &&
      (!profileRatingsPage || profileRatingsPage.classList.contains('hidden')) &&
      (!giftCardsPage || giftCardsPage.classList.contains('hidden')) &&
      (!settingsPage || settingsPage.classList.contains('hidden')) &&
      (!developerPage || developerPage.classList.contains('hidden')) &&
      (!cardSetupPage || cardSetupPage.classList.contains('hidden'));
    if ($$('.modal-backdrop:not(.hidden)').length === 0 && noFullScreenPageOpen) document.body.style.overflow = '';
  }
  var globeButtons = [$('#openGlobe'), $('#openGlobeTop'), $('#openGlobeTile'), $('#openGlobeHero')];
  globeButtons.forEach(function (button) {
    if (button) button.addEventListener('click', function () { openModal('globeModal'); });
  });
  var userProfileTile = $('#openUserProfileTile');
  if (userProfileTile) userProfileTile.addEventListener('click', function () { openModal('profileModal', userProfileTile); });
  function openPaymentMethodsPage(returnFocusTo) {
    var page = $('#paymentMethodsPage');
    if (!page) return;
    if (returnFocusTo) modalReturnFocus.paymentMethodsPage = returnFocusTo;
    page.classList.remove('hidden');
    page.scrollTop = 0;
    document.body.style.overflow = 'hidden';
    var back = $('#closePaymentMethodsPage');
    if (back) back.focus();
  }
  var paymentMethodsTile = $('#openPaymentMethodsTile');
  if (paymentMethodsTile) paymentMethodsTile.addEventListener('click', function (event) {
    event.preventDefault();
    openPaymentMethodsPage(paymentMethodsTile);
  });
  var openProfileFromPayments = $('#openProfileFromPayments');
  if (openProfileFromPayments) openProfileFromPayments.addEventListener('click', function () {
    closeModal('paymentMethodsPage');
    openModal('profileModal', userProfileTile || openProfileFromPayments);
  });
  var openContactsPage = function (returnFocusTo) {
    var page = $('#contacto');
    if (!page) return;
    if (returnFocusTo) modalReturnFocus.contacto = returnFocusTo;
    page.classList.remove('hidden');
    page.scrollTop = 0;
    document.body.style.overflow = 'hidden';
    var back = $('#closeContactsPage');
    if (back) back.focus();
  };
  ['#openContactsTile', '#openDesignContactTile'].forEach(function (selector) {
    var trigger = $(selector);
    if (trigger) trigger.addEventListener('click', function (event) {
      event.preventDefault();
      openContactsPage(trigger);
    });
  });
  var closeContactsPage = $('#closeContactsPage');
  if (closeContactsPage) closeContactsPage.addEventListener('click', function () {
    var contactsPage = $('#contacto');
    if (contactsPage) contactsPage.classList.remove('developer-contact-overlay');
    closeModal('contacto');
  });

  // Reseñas uses its own full-screen white page, matching Contacts and Settings.
  var reviewsTile = $('#openReviewsTile');
  var reviewsPage = $('#reviewsPage');
  function openReviewsPage(returnFocusTo) {
    if (!reviewsPage) return;
    if (returnFocusTo) modalReturnFocus.reviewsPage = returnFocusTo;
    reviewsPage.classList.remove('hidden');
    reviewsPage.scrollTop = 0;
    document.body.style.overflow = 'hidden';
    var back = $('#closeReviewsPage');
    if (back) back.focus();
  }
  if (reviewsTile) reviewsTile.addEventListener('click', function () { openReviewsPage(reviewsTile); });
  var closeReviewsPage = $('#closeReviewsPage');
  if (closeReviewsPage) closeReviewsPage.addEventListener('click', function () { closeModal('reviewsPage'); });

  // Portal Verse Store: Portal Cards, Portal Coins and the separate EXP rewards area.
  var giftCardsTile = $('#openGiftCardsTile');
  var giftCardsPage = $('#giftCardsPage');
  function openGiftCardsPage(returnFocusTo) {
    if (!giftCardsPage) return;
    if (returnFocusTo) modalReturnFocus.giftCardsPage = returnFocusTo;
    giftCardsPage.classList.remove('hidden');
    giftCardsPage.scrollTop = 0;
    document.body.style.overflow = 'hidden';
    var back = $('#closeGiftCardsPage');
    if (back) back.focus();
    window.dispatchEvent(new CustomEvent('makii:request-rewards-refresh'));
    var policyAck = $('#portalStoreNoticeAck');
    var policyContinue = $('#portalStoreNoticeContinue');
    if (policyAck) policyAck.checked = false;
    if (policyContinue) policyContinue.disabled = true;
    openModal('portalStorePolicyModal');
    if (policyAck) policyAck.focus();
  }
  if (giftCardsTile) giftCardsTile.addEventListener('click', function () { openGiftCardsPage(giftCardsTile); });
  var closeGiftCardsPage = $('#closeGiftCardsPage');
  if (closeGiftCardsPage) closeGiftCardsPage.addEventListener('click', function () { closeModal('giftCardsPage'); });
  var portalStoreNoticeAck = $('#portalStoreNoticeAck');
  var portalStoreNoticeContinue = $('#portalStoreNoticeContinue');
  if (portalStoreNoticeAck && portalStoreNoticeContinue) {
    portalStoreNoticeAck.addEventListener('change', function () {
      portalStoreNoticeContinue.disabled = !portalStoreNoticeAck.checked;
    });
    portalStoreNoticeContinue.addEventListener('click', function () {
      if (!portalStoreNoticeAck.checked) return;
      closeModal('portalStorePolicyModal');
    });
  }
  $$('.portal-store-category-nav a').forEach(function (link) {
    link.addEventListener('click', function (event) {
      var selector = link.getAttribute('href');
      var target = selector && $(selector, giftCardsPage);
      if (!target || !giftCardsPage) return;
      event.preventDefault();
      var top = target.getBoundingClientRect().top - giftCardsPage.getBoundingClientRect().top + giftCardsPage.scrollTop - 12;
      giftCardsPage.scrollTo({ top: top, behavior: window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    });
  });
  var openGiftCardsFromProfile = $('#openGiftCardsFromProfile');
  if (openGiftCardsFromProfile) openGiftCardsFromProfile.addEventListener('click', function () {
    closeModal('profileModal');
    openGiftCardsPage(giftCardsTile || userProfileTile || openGiftCardsFromProfile);
  });
  var profilePaymentConnectionCard = $('#profilePaymentConnectionCard');
  if (profilePaymentConnectionCard) profilePaymentConnectionCard.addEventListener('click', function () {
    closeModal('profileModal');
    openPaymentMethodsPage(paymentMethodsTile || profilePaymentConnectionCard);
  });
  var profileGiftStoreShortcut = $('#profileOpenGiftStoreShortcut');
  if (profileGiftStoreShortcut) profileGiftStoreShortcut.addEventListener('click', function () {
    closeModal('profileModal');
    openGiftCardsPage(giftCardsTile || profileGiftStoreShortcut);
  });
  var profileRewardsShortcut = $('#profileOpenRewardsShortcut');
  if (profileRewardsShortcut) profileRewardsShortcut.addEventListener('click', function () {
    closeModal('profileModal');
    openGiftCardsPage(giftCardsTile || profileRewardsShortcut);
    window.setTimeout(function () {
      var loyaltySection = giftCardsPage && giftCardsPage.querySelector('.gift-cards-loyalty-section');
      if (!loyaltySection || !giftCardsPage) return;
      var top = loyaltySection.getBoundingClientRect().top - giftCardsPage.getBoundingClientRect().top + giftCardsPage.scrollTop - 18;
      giftCardsPage.scrollTo({ top: top, behavior: window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    }, 120);
  });
  var profileRatingsShortcut = $('#profileOpenRatingsShortcut');
  var profileRatingsPage = $('#profileRatingsPage');
  function openProfileRatingsPage(returnFocusTo) {
    if (!profileRatingsPage) return;
    if (returnFocusTo) modalReturnFocus.profileRatingsPage = returnFocusTo;
    closeModal('profileModal');
    profileRatingsPage.classList.remove('hidden');
    profileRatingsPage.scrollTop = 0;
    document.body.style.overflow = 'hidden';
    var back = $('#closeProfileRatingsPage');
    if (back) back.focus();
  }
  if (profileRatingsShortcut) profileRatingsShortcut.addEventListener('click', function () { openProfileRatingsPage(userProfileTile || profileRatingsShortcut); });
  var closeProfileRatingsPage = $('#closeProfileRatingsPage');
  if (closeProfileRatingsPage) closeProfileRatingsPage.addEventListener('click', function () { closeModal('profileRatingsPage'); });
  function openProfileFromGiftCards(trigger) {
    closeModal('giftCardsPage');
    openModal('profileModal', userProfileTile || trigger || giftCardsTile);
  }
  var giftCardsSignInButton = $('#giftCardsSignInButton');
  if (giftCardsSignInButton) giftCardsSignInButton.addEventListener('click', function () { openProfileFromGiftCards(giftCardsSignInButton); });
  var giftCardsOpenAccountButton = $('#giftCardsOpenAccountButton');
  if (giftCardsOpenAccountButton) giftCardsOpenAccountButton.addEventListener('click', function () { openProfileFromGiftCards(giftCardsOpenAccountButton); });

  // Portal Verse product details remain informational until consultation, checkout and issuance are configured.
  var portalCardDetails = {
    silver: { title: 'Portal Card SILVER', discount: '10% de descuento', price: 'Precio por definir', description: 'Portal Card SILVER de un solo uso para un proyecto elegible. Puede regalarse a otra persona. Después de utilizarla, deberás completar 3 proyectos adicionales a precio normal, entregados y pagados, antes de comprar otra.' },
    gold: { title: 'Portal Card GOLD', discount: '20% de descuento', price: 'Precio por definir', description: 'Portal Card GOLD de un solo uso para un proyecto elegible. Puede regalarse a otra persona. Después de utilizarla, deberás completar 3 proyectos adicionales a precio normal, entregados y pagados, antes de comprar otra.' },
    diamond: { title: 'Portal Card DIAMOND', discount: '30% de descuento', price: 'Precio por definir', description: 'Portal Card DIAMOND de un solo uso para un proyecto elegible. Puede regalarse a otra persona. Después de utilizarla, deberás completar 3 proyectos adicionales a precio normal, entregados y pagados, antes de comprar otra.' },
    rubbie: { title: 'Portal Card RUBBIE DELUXE', discount: '50% de descuento', price: 'Precio por definir', description: 'Portal Card RUBBIE DELUXE de un solo uso para un proyecto elegible. Puede regalarse a otra persona. Después de utilizarla, deberás completar 3 proyectos adicionales a precio normal, entregados y pagados, antes de comprar otra.' }
  };
  $$('[data-gift-card-info]').forEach(function (button) {
    button.addEventListener('click', function () {
      var details = portalCardDetails[button.getAttribute('data-gift-card-info')];
      if (!details) return;
      var title = $('#giftCardInfoTitle');
      var discount = $('#giftCardInfoDiscount');
      var price = $('#giftCardInfoPrice');
      var description = $('#giftCardInfoDescription');
      if (title) title.textContent = details.title;
      if (discount) discount.textContent = details.discount;
      if (price) price.textContent = details.price;
      if (description) description.textContent = details.description;
      openModal('giftCardPurchaseInfoModal', button);
    });
  });
  var portalCoinDetails = {
    '300': { price: '$400 MXN', text: 'Paquete de 300 Portal Coins. Puede utilizarse en modificaciones y servicios adicionales después de que la programadora confirme el alcance.' },
    '800': { price: '$800 MXN', text: 'Paquete de 800 Portal Coins. Puede utilizarse en modificaciones y servicios adicionales después de que la programadora confirme el alcance.' },
    '1500': { price: '$1,700 MXN', text: 'Paquete de 1,500 Portal Coins. Puede utilizarse en modificaciones y servicios adicionales después de que la programadora confirme el alcance.' },
    '2000': { price: '$2,800 MXN', text: 'Paquete de 2,000 Portal Coins. Al superar $2,000 MXN, requiere que envíes tu idea y recibas autorización manual antes de la compra.' },
    '3500': { price: '$4,000 MXN', text: 'Paquete de 3,500 Portal Coins. Al superar $2,000 MXN, requiere que envíes tu idea y recibas autorización manual antes de la compra.' }
  };
  $$('[data-portal-coin-info]').forEach(function (button) {
    button.addEventListener('click', function () {
      var amount = button.getAttribute('data-portal-coin-info');
      var details = portalCoinDetails[amount];
      if (!details) return;
      var title = $('#giftCardInfoTitle');
      var discount = $('#giftCardInfoDiscount');
      var price = $('#giftCardInfoPrice');
      var description = $('#giftCardInfoDescription');
      if (title) title.textContent = 'Paquete Portal Coins — ' + Number(amount).toLocaleString('es-MX') + ' PC';
      if (discount) discount.textContent = 'Créditos digitales';
      if (price) price.textContent = details.price;
      if (description) description.textContent = details.text;
      openModal('giftCardPurchaseInfoModal', button);
    });
  });

  function renderGiftCardsState(state) {
    state = state || {};
    var signedIn = state.signedIn === true;
    var loading = signedIn && state.loading === true;
    var totalExp = Math.max(0, Number(state.totalExp) || 0);
    var level = Math.max(1, Math.min(10, Number(state.level) || 1));
    var targetExp = 51100;
    var remaining = Math.max(0, targetExp - totalExp);
    var percent = Math.min(100, Math.max(0, (totalExp / targetExp) * 100));
    var unlocked = signedIn && (state.discountUnlocked === true || level >= 10);
    var loginGate = $('#giftCardsLoginGate');
    var memberState = $('#giftCardsMemberState');
    var visual = $('#giftCardVisual');
    if (loginGate) loginGate.hidden = signedIn;
    if (memberState) memberState.hidden = !signedIn;
    if (visual) visual.classList.toggle('is-unlocked', unlocked);
    var levelValue = $('#giftCardsLevelValue');
    if (levelValue) levelValue.textContent = loading ? 'CONSULTANDO…' : 'NIVEL ' + level;
    var expValue = $('#giftCardsExpValue');
    if (expValue) expValue.textContent = loading ? '—' : totalExp.toLocaleString('es-MX') + ' EXP';
    var progressValue = $('#giftCardsProgressValue');
    if (progressValue) progressValue.textContent = loading ? 'Sincronizando tu cuenta…' : Math.min(totalExp, targetExp).toLocaleString('es-MX') + ' / 51,100 EXP';
    var remainingValue = $('#giftCardsRemainingValue');
    if (remainingValue) remainingValue.textContent = loading ? 'ACTUALIZANDO' : (unlocked ? 'META COMPLETADA' : 'FALTAN ' + remaining.toLocaleString('es-MX') + ' EXP');
    var progressFill = $('#giftCardsProgressFill');
    if (progressFill) progressFill.style.width = percent + '%';
    var progressTrack = $('#giftCardsProgressTrack');
    if (progressTrack) progressTrack.setAttribute('aria-valuenow', String(Math.min(totalExp, targetExp)));
    var statusTitle = $('#giftCardStatusTitle');
    if (statusTitle) statusTitle.textContent = loading ? 'Consultando tu beneficio' : (unlocked ? 'Tu beneficio está desbloqueado' : 'Un descuento por desbloquear');
    var statusText = $('#giftCardStatusText');
    if (statusText) statusText.textContent = loading
      ? 'Estamos sincronizando tu nivel y experiencia con la cuenta de cliente.'
      : (unlocked
        ? 'Has alcanzado el nivel 10 de Makii Rewards. El beneficio ya está desbloqueado; sus condiciones y proceso de canje están pendientes de configuración.'
        : 'Alcanza el nivel 10 y acumula 51,100 EXP para desbloquear tu beneficio de cliente frecuente.');
    var statusBadge = $('#giftCardStatusBadge');
    if (statusBadge) statusBadge.textContent = loading ? 'SINCRONIZANDO' : (unlocked ? 'DESBLOQUEADA' : (signedIn ? 'EN PROGRESO' : 'BLOQUEADA'));
    var quickRewardsLevel = $('#profileQuickRewardsLevel');
    if (quickRewardsLevel) quickRewardsLevel.textContent = loading ? 'Sincronizando tu nivel…' : (signedIn ? 'Nivel ' + level + ' · tu progreso y beneficios.' : 'Inicia sesión para consultar tu progreso.');
    var lockedNote = $('#giftCardsLockedNote');
    var unlockedNote = $('#giftCardsUnlockedNote');
    if (lockedNote) lockedNote.hidden = !signedIn || unlocked;
    if (loading && lockedNote) lockedNote.querySelector('span').textContent = 'Estamos consultando el saldo de EXP de tu cuenta. El progreso se actualizará en cuanto termine la sincronización.';
    else if (lockedNote) lockedNote.querySelector('span').textContent = 'Los proyectos se contabilizan cuando han sido entregados y pagados. Al activarse la cartera, se acreditarán la EXP y las Portal Coins correspondientes; los patrocinios verificados también pueden sumar EXP.';
    if (unlockedNote) unlockedNote.hidden = !unlocked;
  }
  window.addEventListener('makii:rewards-updated', function (event) { renderGiftCardsState(event.detail); });

  // Configuración is a standalone full-screen page, independent from the profile modal.
  var userSettingsTile = $('#openSettingsTile');
  var userSettingsPage = $('#userSettingsPage');
  function openUserSettingsPage(returnFocusTo) {
    if (!userSettingsPage) return;
    if (returnFocusTo) modalReturnFocus.userSettingsPage = returnFocusTo;
    userSettingsPage.classList.remove('hidden');
    userSettingsPage.scrollTop = 0;
    document.body.style.overflow = 'hidden';
    var back = $('#closeUserSettingsPage');
    if (back) back.focus();
  }
  if (userSettingsTile) userSettingsTile.addEventListener('click', function () { openUserSettingsPage(userSettingsTile); });
  var closeUserSettingsPage = $('#closeUserSettingsPage');
  if (closeUserSettingsPage) closeUserSettingsPage.addEventListener('click', function () { closeModal('userSettingsPage'); });
  var openProfileFromSettings = $('#openProfileFromSettings');
  if (openProfileFromSettings) openProfileFromSettings.addEventListener('click', function () {
    closeModal('userSettingsPage');
    openModal('profileModal', userProfileTile || openProfileFromSettings);
  });
  var openLanguageSettings = $('#openLanguageSettings');
  if (openLanguageSettings) openLanguageSettings.addEventListener('click', function () {
    openModal('settingsLanguageModal', openLanguageSettings);
  });
  var openTermsFromSettings = $('#openTermsFromSettings');
  if (openTermsFromSettings) openTermsFromSettings.addEventListener('click', function () {
    openModal('settingsTermsModal', openTermsFromSettings);
  });
  var openAgeConfirmationFromSettings = $('#openAgeConfirmationFromSettings');
  if (openAgeConfirmationFromSettings) openAgeConfirmationFromSettings.addEventListener('click', function () {
    openModal('settingsAgeModal', openAgeConfirmationFromSettings);
  });
  var managePaymentMethodsFromSettings = $('#managePaymentMethodsFromSettings');
  if (managePaymentMethodsFromSettings) managePaymentMethodsFromSettings.addEventListener('click', function () {
    closeModal('userSettingsPage');
    openPaymentMethodsPage(paymentMethodsTile || managePaymentMethodsFromSettings);
  });
  var openRewardsFromSettings = $('#openRewardsFromSettings');
  if (openRewardsFromSettings) openRewardsFromSettings.addEventListener('click', function () {
    closeModal('userSettingsPage');
    openModal('profileModal', userProfileTile || openRewardsFromSettings);
    window.setTimeout(function () {
      var rewardsCard = $('#profileRewardsCard');
      var profileViewport = $('#profileModal .profile-window');
      if (!rewardsCard || !profileViewport || $('#profileAccountPanel').hidden) return;
      var top = rewardsCard.getBoundingClientRect().top - profileViewport.getBoundingClientRect().top + profileViewport.scrollTop - 12;
      profileViewport.scrollTo({ top: top, behavior: window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    }, 120);
  });
  var openHelpFromSettings = $('#openHelpFromSettings');
  if (openHelpFromSettings) openHelpFromSettings.addEventListener('click', function () {
    closeModal('userSettingsPage');
    openModal('helpModal', userSettingsTile || openHelpFromSettings);
    if (window.MakiiLiveReaction && typeof window.MakiiLiveReaction.onHelpConsulted === 'function') {
      window.MakiiLiveReaction.onHelpConsulted();
    }
  });
  var openFeedbackFromSettings = $('#openFeedbackFromSettings');
  if (openFeedbackFromSettings) openFeedbackFromSettings.addEventListener('click', function () {
    openModal('settingsFeedbackModal', openFeedbackFromSettings);
    var feedbackMessage = $('#settingsFeedbackMessage');
    if (feedbackMessage) feedbackMessage.focus();
  });
  var settingsFeedbackForm = $('#settingsFeedbackForm');
  if (settingsFeedbackForm) settingsFeedbackForm.addEventListener('submit', function (event) {
    event.preventDefault();
    var category = $('#settingsFeedbackCategory').value;
    var message = $('#settingsFeedbackMessage').value.trim();
    if (!message) { $('#settingsFeedbackMessage').focus(); return; }
    var subject = '[Makii Portfolio] ' + category;
    var body = 'Tipo: ' + category + '\n\nComentario:\n' + message;
    var mailto = 'mailto:makiideveloper@gmail.com?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body);
    closeModal('settingsFeedbackModal');
    window.location.href = mailto;
    toast('Se abrió tu aplicación de correo para revisar y enviar el comentario.');
  });
  // Public developer presentation is a standalone page, separate from the customer account.
  function openDeveloperProfilePage(returnFocusTo) {
    var page = $('#developerProfilePage');
    if (!page) return;
    if (returnFocusTo) modalReturnFocus.developerProfilePage = returnFocusTo;
    page.classList.remove('hidden');
    page.scrollTop = 0;
    document.body.style.overflow = 'hidden';
    var back = $('#closeDeveloperProfilePage');
    if (back) back.focus();
  }
  var programmerProfileTile = $('#openProgrammerProfileTile');
  if (programmerProfileTile) programmerProfileTile.addEventListener('click', function () { openDeveloperProfilePage(programmerProfileTile); });
  var developerContactCta = $('#developerContactCta');
  if (developerContactCta) developerContactCta.addEventListener('click', function () {
    var returnTrigger = modalReturnFocus.developerProfilePage || programmerProfileTile || developerContactCta;
    var openedFromGlobe = !!(returnTrigger && returnTrigger.closest && returnTrigger.closest('#globeModal'));
    closeModal('developerProfilePage');
    var contactsPage = $('#contacto');
    if (contactsPage && openedFromGlobe) contactsPage.classList.add('developer-contact-overlay');
    openContactsPage(returnTrigger);
  });
  // Contactos uses real external anchors; no placeholder handlers are needed.
  $$('[data-close]').forEach(function (button) {
    button.addEventListener('click', function () { closeModal(button.getAttribute('data-close')); });
  });
  // Globe Mode's icon-only holographic navigation feed.
  function clearWorldSelection() {
    activeWorldProject = null;
    $$('.world-project').forEach(function (button) {
      button.classList.remove('selected');
      updateProjectCountryUI(button, null);
    });
    if ($('#sceneCountry')) $('#sceneCountry').textContent = 'SIN PAÍS SELECCIONADO';
    if ($('#sceneCoordinates')) $('#sceneCoordinates').textContent = '—';
    if ($('#worldCountryValue')) $('#worldCountryValue').textContent = 'Sin seleccionar';
    if ($('#worldOpenProject')) $('#worldOpenProject').disabled = true;
    var statusValue = $('.world-detail-data span:first-child b');
    if (statusValue) statusValue.textContent = 'ESPERANDO';
    var label = $('#worldDetail .detail-label');
    var heading = $('#worldDetail h3');
    var paragraph = $('#worldDetail p');
    if (label) label.textContent = 'PROJECT FILE / READY';
    if (heading) heading.textContent = 'Selecciona un trabajo';
    if (paragraph) paragraph.textContent = 'Al elegir un trabajo, el sistema consulta sus coordenadas, identifica el país y lo resalta sobre la textura terrestre.';
    if (window.MakiiEarth3D && typeof window.MakiiEarth3D.clearTarget === 'function') window.MakiiEarth3D.clearTarget();
  }

  $$('[data-globe-action]').forEach(function (button) {
    button.addEventListener('click', function (event) {
      var action = button.getAttribute('data-globe-action');
      if (action === 'world') {
        // Vista general restores the Earth's original orientation and the camera pose
        // together. The project selection and Earth highlighting remain unchanged.
        if (window.MakiiEarth3D && typeof window.MakiiEarth3D.resetView === 'function') window.MakiiEarth3D.resetView();
        $$('.globe-nav-button').forEach(function (item) { item.classList.toggle('is-active', item === button); });
      } else if (action === 'zoom-in' || action === 'zoom-out') {
        if (window.MakiiEarth3D && typeof window.MakiiEarth3D.zoomBy === 'function') {
          window.MakiiEarth3D.stepZoom(action === 'zoom-in' ? -1 : 1);
        }
      } else if (action === 'projects') {
        // The slideshow launcher has its own explicit handler in initProjectSlideshow.
        // Keeping this branch inert avoids duplicate toggles if the navigation is re-mounted.
      } else if (action === 'back') {
        clearWorldSelection();
        if (window.MakiiEarth3D && typeof window.MakiiEarth3D.resetView === 'function') window.MakiiEarth3D.resetView();
        $$('.globe-nav-button').forEach(function (item) { item.classList.toggle('is-active', item.getAttribute('data-globe-action') === 'world'); });
      } else if (action === 'help') {
        openModal('helpModal');
        if (window.MakiiLiveReaction && typeof window.MakiiLiveReaction.onHelpConsulted === 'function') {
          window.MakiiLiveReaction.onHelpConsulted();
        }
      } else if (action === 'home') {
        // Home is intentionally a pure modal exit: the portal menu is already
        // rendered underneath this backdrop. Avoid extra focus/scroll work here;
        // the previous rAF + scrollTo path could trigger another page transition
        // while the expensive 3D scene and its async GeoJSON work were tearing down.
        event.preventDefault();
        event.stopPropagation();
        closeModal('globeModal');
        return;
      }
    });
  });
  // LIVE REACTION: four explicit states, one visible face layer, timed priority handling.
  (function initGlobeLiveReaction() {
    var modal = $('#globeModal');
    var helpModal = $('#helpModal');
    var mascot = $('#globeLiveReaction');
    if (!modal || !mascot) return;

    var staticFace = $('.globe-live-mascot-static', mascot);
    var animatedFace = $('.globe-live-mascot-animated', mascot);
    if (!staticFace || !animatedFace) return;

    // Resting PNGs are intentionally distinct from the two special PNG reactions:
    // sleep = happy-static.png, concentration = neutral-static.png.
    var faces = {
      happy: {
        image: 'assets/sprites/live-reaction/happy-rest.png',
        animation: 'assets/sprites/live-reaction/happy-animation.webp',
        label: 'LIVE REACTION: mascota alegre'
      },
      bored: {
        image: 'assets/sprites/live-reaction/bored-static.png',
        animation: 'assets/sprites/live-reaction/neutral-animation.webp',
        label: 'LIVE REACTION: mascota aburrida por falta de movimiento'
      },
      sleep: {
        image: 'assets/sprites/live-reaction/happy-static.png',
        label: 'LIVE REACTION: mascota dormida por inactividad prolongada'
      },
      focus: {
        image: 'assets/sprites/live-reaction/neutral-static.png',
        label: 'LIVE REACTION: mascota concentrada después de consultar la ayuda'
      }
    };

    // Main expression cycle: 4 seconds animated, then 12 seconds as a still PNG.
    var HAPPY_ANIMATED_MS = 1500;
    var HAPPY_STATIC_MS = 12000;
    var BORED_AFTER_MS = 30000;
    var SLEEP_AFTER_MS = 120000;
    var HELP_DELAY_MS = 10000;
    var HELP_HOLD_MS = 50000;
    var BORED_ANIMATION_MS = 1500;
    var MIN_POINTER_DELTA = 4;
    var POINTER_THROTTLE_MS = 140;

    var state = 'happy';
    var presentation = 'static';
    var lastActivityAt = 0;
    var idleTimer = null;
    var phaseTimer = null;
    var animationTimer = null;
    var helpDelayTimer = null;
    var helpHoldTimer = null;
    var animationToken = 0;
    var focusActive = false;
    var lastPointerX = null;
    var lastPointerY = null;
    var lastPointerActivityAt = 0;
    var isOpen = function () { return !modal.classList.contains('hidden'); };

    function clearTimer(name) {
      if (name) window.clearTimeout(name);
    }

    function clearPhaseTimer() {
      clearTimer(phaseTimer);
      phaseTimer = null;
    }

    function stopAnimatedFace() {
      animationToken += 1;
      clearTimer(animationTimer);
      animationTimer = null;
      animatedFace.onerror = null;
      mascot.classList.remove('is-playing');
      animatedFace.removeAttribute('src');
      presentation = 'static';
    }

    function setState(nextState) {
      var face = faces[nextState];
      if (!face) return false;
      state = nextState;
      mascot.setAttribute('data-mood', nextState);
      mascot.setAttribute('aria-label', face.label);
      return true;
    }

    function showStaticFace(nextState) {
      var face = faces[nextState];
      if (!face || !face.image) return;
      stopAnimatedFace();
      setState(nextState);
      staticFace.src = face.image;
      mascot.style.setProperty('--live-face-mask', 'url("' + face.image + '")');
      presentation = 'static';
    }

    function showAnimatedFace(nextState, duration, onFinish) {
      var face = faces[nextState];
      if (!face || !face.animation || !isOpen()) return;
      stopAnimatedFace();
      setState(nextState);
      mascot.style.setProperty('--live-face-mask', 'url("' + face.image + '")');
      var token = animationToken;
      presentation = 'animated';
      animatedFace.onerror = function () {
        if (token !== animationToken) return;
        finishAnimatedFace(token, onFinish);
      };
      // A unique query restarts the animated WebP from frame zero without overlapping layers.
      animatedFace.src = face.animation + '?reaction=' + token;
      mascot.classList.add('is-playing');
      animationTimer = window.setTimeout(function () {
        finishAnimatedFace(token, onFinish);
      }, duration);
    }

    function finishAnimatedFace(token, onFinish) {
      if (token !== animationToken) return;
      clearTimer(animationTimer);
      animationTimer = null;
      animatedFace.onerror = null;
      mascot.classList.remove('is-playing');
      animatedFace.removeAttribute('src');
      presentation = 'static';
      if (typeof onFinish === 'function') onFinish();
    }

    function startHappyCycle() {
      if (!isOpen() || focusActive) return;
      clearPhaseTimer();
      showAnimatedFace('happy', HAPPY_ANIMATED_MS, function () {
        if (!isOpen() || focusActive || state !== 'happy') return;
        showStaticFace('happy');
        phaseTimer = window.setTimeout(function () {
          if (isOpen() && !focusActive && state === 'happy') startHappyCycle();
        }, HAPPY_STATIC_MS);
      });
    }

    function enterBored() {
      if (!isOpen() || focusActive || state === 'sleep') return;
      clearPhaseTimer();
      showAnimatedFace('bored', BORED_ANIMATION_MS, function () {
        if (isOpen() && !focusActive && state === 'bored') showStaticFace('bored');
      });
    }

    function enterSleep() {
      if (!isOpen() || focusActive) return;
      clearPhaseTimer();
      showStaticFace('sleep');
    }

    function clearIdleTimer() {
      clearTimer(idleTimer);
      idleTimer = null;
    }

    function checkIdleDeadline() {
      idleTimer = null;
      if (!isOpen() || focusActive) return;
      var elapsed = Date.now() - lastActivityAt;
      if (elapsed >= SLEEP_AFTER_MS) {
        enterSleep();
        return;
      }
      if (elapsed >= BORED_AFTER_MS && state === 'happy') enterBored();
      scheduleIdleDeadline();
    }

    function scheduleIdleDeadline() {
      clearIdleTimer();
      if (!isOpen() || focusActive) return;
      var elapsed = Date.now() - lastActivityAt;
      var nextDeadline = elapsed < BORED_AFTER_MS ? BORED_AFTER_MS : SLEEP_AFTER_MS;
      idleTimer = window.setTimeout(checkIdleDeadline, Math.max(0, nextDeadline - elapsed));
    }

    function registerActivity() {
      if (!isOpen()) return;
      lastActivityAt = Date.now();
      scheduleIdleDeadline();
      if (focusActive) return;
      if (state === 'bored' || state === 'sleep') {
        clearPhaseTimer();
        startHappyCycle();
      }
    }

    function onHelpConsulted() {
      if (!isOpen()) return;
      clearTimer(helpDelayTimer);
      clearTimer(helpHoldTimer);
      helpDelayTimer = null;
      helpHoldTimer = null;

      // The click itself is activity; the focused expression deliberately waits 10 seconds.
      lastActivityAt = Date.now();
      scheduleIdleDeadline();

      helpDelayTimer = window.setTimeout(function () {
        helpDelayTimer = null;
        if (!isOpen()) return;
        focusActive = true;
        clearIdleTimer();
        clearPhaseTimer();
        showStaticFace('focus');
        helpHoldTimer = window.setTimeout(function () {
          helpHoldTimer = null;
          focusActive = false;
          applyStateFromElapsedTime();
        }, HELP_HOLD_MS);
      }, HELP_DELAY_MS);
    }

    function applyStateFromElapsedTime() {
      if (!isOpen() || focusActive) return;
      var elapsed = Date.now() - lastActivityAt;
      if (elapsed >= SLEEP_AFTER_MS) enterSleep();
      else if (elapsed >= BORED_AFTER_MS) enterBored();
      else startHappyCycle();
      scheduleIdleDeadline();
    }

    // Pointer movement is counted only as activity (for the 30s/2min timers).
    // It never changes the mascot's position or makes it follow the cursor.
    document.addEventListener('pointermove', function (event) {
      if (!isOpen()) return;
      var target = event.target;
      var insideGlobe = modal.contains(target);
      var insideHelp = helpModal && helpModal.contains(target);
      if (!insideGlobe && !insideHelp) return;

      var x = event.clientX;
      var y = event.clientY;
      if (lastPointerX === null || lastPointerY === null) {
        lastPointerX = x;
        lastPointerY = y;
        return;
      }
      var dx = x - lastPointerX;
      var dy = y - lastPointerY;
      lastPointerX = x;
      lastPointerY = y;
      if ((Math.abs(dx) + Math.abs(dy)) < MIN_POINTER_DELTA) return;

      var now = Date.now();
      if (now - lastPointerActivityAt < POINTER_THROTTLE_MS) return;
      lastPointerActivityAt = now;
      registerActivity();
    }, { passive: true, capture: true });

    document.addEventListener('pointerdown', function (event) {
      if (!isOpen()) return;
      var target = event.target;
      if (!modal.contains(target) && !(helpModal && helpModal.contains(target))) return;
      if (target && target.closest && target.closest('.modal-close, .globe-live-reaction')) return;
      registerActivity();
    }, true);

    document.addEventListener('wheel', function (event) {
      if (isOpen() && modal.contains(event.target)) registerActivity();
    }, { passive: true, capture: true });

    document.addEventListener('keydown', function (event) {
      if (!isOpen() || event.repeat) return;
      var target = event.target;
      if (!modal.contains(target) && !(helpModal && helpModal.contains(target))) return;
      if (event.key === 'Enter' || event.key === ' ' || event.key === 'ArrowUp' ||
          event.key === 'ArrowDown' || event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        registerActivity();
      }
    }, true);

    window.MakiiLiveReaction = {
      onOpen: function () {
        clearIdleTimer();
        clearPhaseTimer();
        clearTimer(helpDelayTimer);
        clearTimer(helpHoldTimer);
        helpDelayTimer = null;
        helpHoldTimer = null;
        focusActive = false;
        lastActivityAt = Date.now();
        lastPointerX = null;
        lastPointerY = null;
        lastPointerActivityAt = 0;
        stopAnimatedFace();
        startHappyCycle();
        scheduleIdleDeadline();
      },
      onClose: function () {
        clearIdleTimer();
        clearPhaseTimer();
        clearTimer(helpDelayTimer);
        clearTimer(helpHoldTimer);
        helpDelayTimer = null;
        helpHoldTimer = null;
        focusActive = false;
        lastActivityAt = 0;
        stopAnimatedFace();
        showStaticFace('happy');
      },
      onProjectSelect: function () { registerActivity(); },
      onActivity: registerActivity,
      onHelpConsulted: onHelpConsulted
    };

    // Initial state before the visitor opens Globe Mode.
    showStaticFace('happy');
  })();

  $$('.modal-backdrop').forEach(function (backdrop) {
    backdrop.addEventListener('click', function (event) {
      if (event.target !== backdrop) return;
      if (backdrop.id === 'portalStorePolicyModal') return;
      if (backdrop.id === 'profileAvatarEditor' && backdrop.classList.contains('is-uploading')) return;
      closeModal(backdrop.id);
    });
  });
  document.addEventListener('keydown', function (event) {
    if (event.key !== 'Escape') return;
    var portalStorePolicy = $('#portalStorePolicyModal');
    if (portalStorePolicy && !portalStorePolicy.classList.contains('hidden')) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    // The regional project chooser sits above Globe Mode. Escape closes only
    // that chooser first, leaving the globe and its current pose untouched.
    var chooser = $('#projectChoiceModal');
    if (chooser && !chooser.classList.contains('hidden')) {
      closeModal('projectChoiceModal');
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    var developerPage = $('#developerProfilePage');
    if (developerPage && !developerPage.classList.contains('hidden')) {
      closeModal('developerProfilePage');
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    var cardSetupOverlay = $('#cardSetupPage');
    if (cardSetupOverlay && !cardSetupOverlay.classList.contains('hidden')) {
      window.dispatchEvent(new CustomEvent('makii:close-card-setup'));
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    var settingsDialogIds = ['giftCardPurchaseInfoModal', 'settingsFeedbackModal', 'settingsAgeModal', 'settingsTermsModal', 'settingsLanguageModal'];
    for (var settingsDialogIndex = 0; settingsDialogIndex < settingsDialogIds.length; settingsDialogIndex += 1) {
      var settingsDialog = $('#' + settingsDialogIds[settingsDialogIndex]);
      if (settingsDialog && !settingsDialog.classList.contains('hidden')) {
        closeModal(settingsDialogIds[settingsDialogIndex]);
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
    }
    var giftCardsOverlay = $('#giftCardsPage');
    if (giftCardsOverlay && !giftCardsOverlay.classList.contains('hidden')) {
      closeModal('giftCardsPage');
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    var paymentOverlay = $('#paymentMethodsPage');
    if (paymentOverlay && !paymentOverlay.classList.contains('hidden')) {
      closeModal('paymentMethodsPage');
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    var contactsOverlay = $('#contacto');
    if (contactsOverlay && !contactsOverlay.classList.contains('hidden')) {
      contactsOverlay.classList.remove('developer-contact-overlay');
      closeModal('contacto');
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    var reviewsOverlay = $('#reviewsPage');
    if (reviewsOverlay && !reviewsOverlay.classList.contains('hidden')) {
      closeModal('reviewsPage');
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    var profileRatingsOverlay = $('#profileRatingsPage');
    if (profileRatingsOverlay && !profileRatingsOverlay.classList.contains('hidden')) {
      closeModal('profileRatingsPage');
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    var settingsOverlay = $('#userSettingsPage');
    if (settingsOverlay && !settingsOverlay.classList.contains('hidden')) {
      closeModal('userSettingsPage');
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    var avatarEditorOverlay = $('#profileAvatarEditor');
    if (avatarEditorOverlay && !avatarEditorOverlay.classList.contains('hidden')) {
      if (!avatarEditorOverlay.classList.contains('is-uploading')) {
        window.dispatchEvent(new CustomEvent('makii:avatar-editor-close'));
        closeModal('profileAvatarEditor');
        event.preventDefault();
        event.stopImmediatePropagation();
      }
      return;
    }
    var profileOverlay = $('#profileModal');
    if (profileOverlay && !profileOverlay.classList.contains('hidden')) {
      closeModal('profileModal');
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    if (typeof isProjectSlideshowActive === 'function' && isProjectSlideshowActive() && !$('#projectorCard.is-projecting')) {
      stopProjectSlideshow();
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    $$('.modal-backdrop:not(.hidden)').forEach(function (modal) { closeModal(modal.id); });
  });

  // Project locations are metadata for the work itself (never the visitor's location).
  // Current coordinates are DEMOS and must be replaced with approved, public city-level coordinates.
  var worldProjects = {
    'world-noguera': {
      index: '01', projectId: 'noguera', title: 'Noguera_Cosmetology',
      lat: 19.43, lon: -99.13, countryCodeFallback: 'MX', isDemo: true,
      marker: 'PROJECT · 01', markerX: '50%', markerY: '50%',
      detail: 'Sitio web de cosmetología facial con catálogo de tratamientos, galería de resultados y formulario para solicitar citas.'
    },
    'world-makiiverse': {
      index: '02', projectId: 'makiiverse', title: 'Makiiverse',
      lat: 35.68, lon: 139.69, countryCodeFallback: 'JP', isDemo: true,
      marker: 'PROJECT · 02', markerX: '50%', markerY: '50%',
      detail: 'Plataforma social inspirada en Miiverse, con comunidades de videojuegos, perfiles con Mii y herramientas de comunidad.'
    },
    'world-wut': {
      index: '03', projectId: 'wut-miiverse', title: 'WUT-Miiverse',
      lat: 35.92, lon: 139.38, countryCodeFallback: 'JP', isDemo: true,
      marker: 'PROJECT · 03', markerX: '50%', markerY: '50%',
      detail: 'Prototipo de revival de Miiverse para Wii U real, con Portal OLV, navegación GamePad y puente de identidad Mii.'
    }
  };

  // Feed the 3D scene with public/demo project coordinates for Wii-style paper markers.
  // Marker clustering is calculated by angular distance as the camera zoom changes.
  window.addEventListener('load', function () {
    if (window.MakiiEarth3D && typeof window.MakiiEarth3D.setProjectLocations === 'function') {
      window.MakiiEarth3D.setProjectLocations(Object.keys(worldProjects).map(function (id) {
        var item = worldProjects[id];
        return { id: id, index: item.index, title: item.title, shortTitle: item.projectId, countryCode: item.countryCodeFallback, lat: item.lat, lon: item.lon, isDemo: !!item.isDemo };
      }));
    }
  });

  var activeWorldProject = null;
  // Invalidates asynchronous country-boundary callbacks whenever Globe Mode closes/reopens.
  var globeSessionToken = 0;
  var countryBoundariesPromise = null;
  var countryBoundariesUrl = 'https://raw.githubusercontent.com/datasets/geo-boundaries-world-110m/main/countries.geojson';

  function loadCountryBoundaries() {
    if (!countryBoundariesPromise) {
      countryBoundariesPromise = fetch(countryBoundariesUrl, { mode: 'cors', credentials: 'omit' })
        .then(function (response) {
          if (!response.ok) throw new Error('No se pudieron cargar los límites geográficos.');
          return response.json();
        })
        .then(function (data) {
          if (!data || !Array.isArray(data.features)) throw new Error('El archivo geográfico no tiene un formato válido.');
          return data.features;
        })
        .catch(function (error) {
          countryBoundariesPromise = null;
          throw error;
        });
    }
    return countryBoundariesPromise;
  }

  function nearestLongitude(longitude, reference) {
    var adjusted = longitude;
    while (adjusted - reference > 180) adjusted -= 360;
    while (adjusted - reference < -180) adjusted += 360;
    return adjusted;
  }

  function pointInRing(longitude, latitude, ring) {
    if (!ring || ring.length < 4) return false;
    var points = [];
    var previousLongitude = nearestLongitude(Number(ring[0][0]), longitude);
    points.push([previousLongitude, Number(ring[0][1])]);
    for (var i = 1; i < ring.length; i++) {
      previousLongitude = nearestLongitude(Number(ring[i][0]), previousLongitude);
      points.push([previousLongitude, Number(ring[i][1])]);
    }
    var meanLongitude = points.reduce(function (sum, point) { return sum + point[0]; }, 0) / points.length;
    var adjustedPointLongitude = nearestLongitude(longitude, meanLongitude);
    var inside = false;
    for (var j = 0, k = points.length - 1; j < points.length; k = j++) {
      var xi = points[j][0], yi = points[j][1];
      var xk = points[k][0], yk = points[k][1];
      var cross = (adjustedPointLongitude - xi) * (yk - yi) - (latitude - yi) * (xk - xi);
      if (Math.abs(cross) < 1e-7 && adjustedPointLongitude >= Math.min(xi, xk) - 1e-7 && adjustedPointLongitude <= Math.max(xi, xk) + 1e-7 && latitude >= Math.min(yi, yk) - 1e-7 && latitude <= Math.max(yi, yk) + 1e-7) return true;
      if ((yi > latitude) !== (yk > latitude) && adjustedPointLongitude < ((xk - xi) * (latitude - yi)) / (yk - yi) + xi) inside = !inside;
    }
    return inside;
  }

  function pointInPolygon(longitude, latitude, polygon) {
    if (!polygon || !polygon.length || !pointInRing(longitude, latitude, polygon[0])) return false;
    for (var i = 1; i < polygon.length; i++) {
      if (pointInRing(longitude, latitude, polygon[i])) return false;
    }
    return true;
  }

  function pointInFeature(longitude, latitude, feature) {
    if (!feature || !feature.geometry) return false;
    var geometry = feature.geometry;
    if (geometry.type === 'Polygon') return pointInPolygon(longitude, latitude, geometry.coordinates);
    if (geometry.type === 'MultiPolygon') {
      return geometry.coordinates.some(function (polygon) { return pointInPolygon(longitude, latitude, polygon); });
    }
    return false;
  }

  function detectCountry(latitude, longitude, features) {
    for (var i = 0; i < features.length; i++) {
      var feature = features[i];
      if (pointInFeature(longitude, latitude, feature)) {
        var properties = feature.properties || {};
        var code = properties.iso_a2;
        if (!code || code === '-99') code = properties.postal || '';
        if (code && code !== '-99') {
          return { code: String(code).toUpperCase(), feature: feature, sourceName: properties.admin || properties.name || '' };
        }
      }
    }
    return null;
  }

  function countryNameFromCode(code, fallbackName) {
    if (code && window.Intl && typeof Intl.DisplayNames === 'function') {
      try { return new Intl.DisplayNames(['es-MX'], { type: 'region' }).of(code.toUpperCase()); } catch (error) {}
    }
    var fallbackNames = { MX: 'México', JP: 'Japón', US: 'Estados Unidos', CA: 'Canadá', ES: 'España', AR: 'Argentina', CO: 'Colombia', CL: 'Chile', BR: 'Brasil', GB: 'Reino Unido', FR: 'Francia', DE: 'Alemania' };
    return fallbackNames[code] || fallbackName || 'País no identificado';
  }

  function formatCoordinate(value, positive, negative) {
    return Math.abs(value).toFixed(2) + '° ' + (value >= 0 ? positive : negative);
  }

  function updateProjectCountryUI(button, country) {
    var codeElement = button ? $('[data-country-code]', button) : null;
    if (codeElement) codeElement.textContent = country ? country.code : '··';
  }

  function applyDetectedCountry(id, country, suppressToast) {
    if (activeWorldProject !== id) return;
    var item = worldProjects[id];
    if (!item) return;
    var countryCode = country ? country.code : item.countryCodeFallback;
    var countryName = countryNameFromCode(countryCode, country && country.sourceName);
    var countryFeature = country && country.feature ? country.feature : null;
    var isFallback = !country || !!country.fallback || !country.feature;
    var label = countryName.toUpperCase() + (item.isDemo ? ' · DEMO' : '');
    var countryValue = countryName + (item.isDemo ? ' · ubicación de prueba' : '');

    $('#sceneCountry').textContent = label;
    $('#worldCountryValue').textContent = countryValue;
    var statusValue = $('.world-detail-data span:first-child b');
    if (statusValue) statusValue.textContent = item.isDemo ? 'DEMO' : (isFallback ? 'SIN VERIFICAR' : 'VERIFICADO');
    var projectButton = $('[data-world-project="' + id + '"]');
    updateProjectCountryUI(projectButton, countryCode ? { code: countryCode } : null);

    // Country boundaries can finish loading after the visitor has already
    // rotated the globe or closed the project card. Update only the highlight
    // and label here; never auto-aim the Earth a second time from this callback.
    if (window.MakiiEarth3D && typeof window.MakiiEarth3D.updateTargetCountry === 'function') {
      window.MakiiEarth3D.updateTargetCountry({
        countryFeature: countryFeature,
        countryName: countryName,
        marker: countryCode ? 'PROJECT · ' + countryCode : item.marker
      });
    }
    if (isFallback && !suppressToast) {
      toast('No se pudieron verificar las fronteras. Se muestra el país de respaldo del proyecto.');
    }
  }

  function selectWorldProject(id, openCard, suppressCountryToast) {
    if (openCard !== false && isProjectSlideshowActive()) stopProjectSlideshow();
    if (window.MakiiEarth3D && typeof window.MakiiEarth3D.isProjectorCardLocked === 'function' && window.MakiiEarth3D.isProjectorCardLocked()) return;
    var item = worldProjects[id];
    if (!item) return;
    var changedSelection = activeWorldProject !== id;
    if (window.MakiiLiveReaction && typeof window.MakiiLiveReaction.onProjectSelect === 'function') {
      window.MakiiLiveReaction.onProjectSelect(id, changedSelection);
    }
    activeWorldProject = id;
    $$('.world-project').forEach(function (button) { button.classList.toggle('selected', button.getAttribute('data-world-project') === id); });

    var fallbackGlobe = $('#earthGlobe');
    if (fallbackGlobe) {
      fallbackGlobe.style.transform = 'rotateY(' + (-item.lon) + 'deg) rotateZ(0deg)';
      fallbackGlobe.style.filter = 'none';
    }
    var fallbackMarker = $('#earthMarker');
    if (fallbackMarker) {
      fallbackMarker.style.left = item.markerX;
      fallbackMarker.style.top = item.markerY;
    }
    if ($('#earthMarkerLabel')) $('#earthMarkerLabel').textContent = item.marker;
    $('#sceneCountry').textContent = 'DETECTANDO PAÍS…';
    $('#sceneCoordinates').textContent = formatCoordinate(item.lat, 'N', 'S') + ' / ' + formatCoordinate(item.lon, 'E', 'W');
    $('#worldDetail .detail-label').textContent = 'PROJECT FILE / ' + item.index;
    $('#worldDetail h3').textContent = item.title;
    $('#worldDetail p').textContent = item.detail;
    $('#worldCountryValue').textContent = 'Detectando por coordenadas…';
    var statusValue = $('.world-detail-data span:first-child b');
    if (statusValue) statusValue.textContent = item.isDemo ? 'DEMO' : 'LOCALIZANDO';
    $('#worldOpenProject').disabled = false;

    if (window.MakiiEarth3D && typeof window.MakiiEarth3D.rotateTo === 'function') {
      window.MakiiEarth3D.rotateTo(item);
    }
    if (openCard !== false) {
      window.dispatchEvent(new CustomEvent('makii:projector-open', { detail: { id: id, projectId: item.projectId } }));
    }

    var selectionSession = globeSessionToken;
    loadCountryBoundaries().then(function (features) {
      var globe = $('#globeModal');
      if (selectionSession !== globeSessionToken || !globe || globe.classList.contains('hidden') || activeWorldProject !== id) return;
      if (window.MakiiEarth3D && typeof window.MakiiEarth3D.setCountryBoundaries === 'function') {
        window.MakiiEarth3D.setCountryBoundaries(features);
      }
      var country = detectCountry(item.lat, item.lon, features);
      if (!country && item.countryCodeFallback) country = { code: item.countryCodeFallback, feature: null, fallback: true };
      applyDetectedCountry(id, country, !!suppressCountryToast);
    }).catch(function (error) {
      var globe = $('#globeModal');
      if (selectionSession !== globeSessionToken || !globe || globe.classList.contains('hidden') || activeWorldProject !== id) return;
      console.warn('[Makii Project World] No se pudieron cargar las fronteras de países.', error);
      applyDetectedCountry(id, null, !!suppressCountryToast);
    });
  }

  $$('.world-project').forEach(function (button) {
    button.addEventListener('click', function () { selectWorldProject(button.getAttribute('data-world-project')); });
  });

  function closeProjectChoice() {
    var modal = $('#projectChoiceModal');
    if (modal) modal.classList.add('hidden');
  }

  function openProjectChoice(ids) {
    var availableIds = ids.filter(function (id, index, all) {
      return worldProjects[id] && all.indexOf(id) === index;
    });
    if (!availableIds.length) return;
    if (availableIds.length === 1) {
      selectWorldProject(availableIds[0]);
      return;
    }

    var modal = $('#projectChoiceModal');
    var list = $('#projectChoiceList');
    if (!modal || !list) {
      toast('Hay varios proyectos en esta ubicación, pero no se pudo abrir el selector.');
      return;
    }

    // Keep the legacy side list closed: grouped markers now use the same
    // holographic dialog language as the Help window, then the exact same
    // projector card used for a single-project location.
    var sideList = $('.world-project-list');
    if (sideList) sideList.classList.add('is-collapsed');
    var projectsButton = $('[data-globe-action="projects"]');
    if (projectsButton) {
      projectsButton.classList.remove('is-active');
      projectsButton.setAttribute('aria-pressed', 'false');
    }

    list.innerHTML = '';
    var regionCodes = availableIds.map(function (id) { return worldProjects[id].countryCodeFallback; })
      .filter(function (code, index, all) { return code && all.indexOf(code) === index; });
    var choiceTitle = $('#projectChoiceTitle');
    if (choiceTitle) {
      choiceTitle.textContent = regionCodes.length === 1
        ? 'Proyectos en ' + countryNameFromCode(regionCodes[0])
        : 'Varios proyectos en esta ubicación';
    }
    var choiceIntro = $('.project-choice-intro');
    if (choiceIntro) choiceIntro.textContent = 'Hay ' + availableIds.length + ' trabajos registrados en esta región. Selecciona cuál deseas explorar.';

    availableIds.forEach(function (id) {
      var item = worldProjects[id];
      var country = countryNameFromCode(item.countryCodeFallback);
      var button = document.createElement('button');
      button.type = 'button';
      button.className = 'help-topic-button project-choice-item';
      button.setAttribute('data-project-choice', id);
      button.setAttribute('aria-label', 'Abrir ' + item.title + ', ' + country);

      var index = document.createElement('span');
      index.className = 'project-choice-index';
      index.textContent = item.index;

      var copy = document.createElement('span');
      copy.className = 'project-choice-copy';
      var title = document.createElement('b');
      title.textContent = item.title;
      var meta = document.createElement('small');
      meta.textContent = (item.projectId === 'noguera' ? 'WEB APP' : (item.projectId === 'makiiverse' ? 'SOCIAL PLATFORM' : 'WII U REVIVAL')) + ' · ' + country.toUpperCase();
      copy.appendChild(title);
      copy.appendChild(meta);

      var arrow = document.createElement('span');
      arrow.className = 'project-choice-arrow';
      arrow.setAttribute('aria-hidden', 'true');
      arrow.textContent = '›';

      button.appendChild(index);
      button.appendChild(copy);
      button.appendChild(arrow);
      button.addEventListener('click', function () {
        closeProjectChoice();
        selectWorldProject(id);
      });
      list.appendChild(button);
    });

    modal.classList.remove('hidden');
    var firstChoice = $('[data-project-choice]', list);
    if (firstChoice) firstChoice.focus();
  }

  window.addEventListener('makii:project-marker-select', function (event) {
    var ids = event && event.detail && Array.isArray(event.detail.projectIds) ? event.detail.projectIds : [];
    if (!ids.length) return;

    // If the clicked marker belongs to a country with multiple registered
    // works, offer the regional chooser even when zoom has separated the
    // physical paper markers. This keeps Japan's two projects discoverable
    // through one consistent interaction at every zoom tier.
    var firstItem = worldProjects[ids[0]];
    var countryCode = firstItem && firstItem.countryCodeFallback;
    var regionalIds = countryCode ? Object.keys(worldProjects).filter(function (id) {
      return worldProjects[id].countryCodeFallback === countryCode;
    }) : [];
    var choices = regionalIds.length > 1 ? regionalIds : ids;

    if (choices.length > 1) {
      closeProjectChoice();
      openProjectChoice(choices);
      return;
    }
    closeProjectChoice();
    selectWorldProject(choices[0]);
  });
  $('#worldOpenProject').addEventListener('click', function () {
    if (!activeWorldProject) {
      toast('Selecciona un proyecto para ver su ficha.');
      return;
    }
    var selected = worldProjects[activeWorldProject];
    if (selected) {
      // Reuse the exact same projector card used by paper-marker selection.
      // Do not open the legacy, visually different project modal.
      window.dispatchEvent(new CustomEvent('makii:projector-open', {
        detail: { id: activeWorldProject, projectId: selected.projectId }
      }));
    }
  });

  // Project descriptions are based on the supplied source archives.
  // The card uses one shared layout for all projects; only content changes.
  var projectData = {
    noguera: {
      title: 'Noguera_Cosmetology',
      preview: 'assets/project-previews/noguera-cosmetology.webp',
      previewAlt: 'Página principal de Noguera Cosmetology con navegación, tratamientos faciales y llamada a reservar cita.',
      summary: 'Sitio web de presentación para un servicio de cosmetología facial. Reúne los tratamientos disponibles, una galería de resultados y una sección para conocer a la especialista. El formulario de contacto permite solicitar una cita y registra los datos de contacto, el tratamiento de interés y los comentarios en Firebase Firestore.',
      features: [
        'Catálogo de diez tratamientos faciales con una breve explicación de cada protocolo.',
        'Galería visual de resultados y sección de presentación de la cosmetóloga.',
        'Formulario de solicitud de citas conectado a Firestore, con registro de solicitudes en estado pendiente.'
      ],
      facts: ['HTML', 'CSS', 'JavaScript', 'Firebase Firestore'],
      note: 'El formulario registra solicitudes para darles seguimiento; no es un calendario de disponibilidad ni confirma automáticamente una hora de cita.'
    },
    makiiverse: {
      title: 'Makiiverse',
      preview: 'assets/project-previews/makiiverse.webp',
      previewAlt: 'Captura de Makiiverse mostrando la sección Communities y su interfaz inspirada en Miiverse para Wii U.',
      summary: 'Plataforma social web inspirada en Miiverse, con una interfaz que retoma la navegación y el lenguaje visual de Wii U. Reúne comunidades de videojuegos, publicaciones, perfiles públicos con Mii, noticias y herramientas de identidad. Firebase aporta autenticación y persistencia a distintas funciones, mientras el proyecto continúa ampliando sus servicios sociales.',
      features: [
        'Directorio de comunidades de videojuegos y vistas para explorar publicaciones y actividad.',
        'Perfiles públicos con representación Mii, gestión de identidad PNID/NNID y opciones de perfil.',
        'Composición de publicaciones con herramientas de dibujo y selección de emociones.',
        'News y notificaciones, además de Mii Clicker con clasificación global y ranking semanal.'
      ],
      facts: ['HTML', 'CSS', 'JavaScript', 'Firebase Authentication', 'Firebase Realtime Database'],
      note: 'Es una plataforma en desarrollo: algunas vistas funcionan como prototipos y las APIs sociales completas todavía no están implementadas.'
    },
    'wut-miiverse': {
      title: 'WUT-Miiverse',
      previewAlt: '',
      summary: 'Proyecto experimental que busca reconstruir una experiencia tipo Miiverse para ejecutarse en hardware Wii U real. Su desarrollo prioriza la compatibilidad con el WebKit antiguo de la consola, JavaScript ES5 y la navegación con el GamePad, en lugar de limitarse a una recreación de escritorio.',
      features: [
        'Flujo First Run con preferencias persistentes y navegación mediante GamePad, cruceta y controles táctiles.',
        'Portal OLV con vistas separadas de Activity Feed, Communities, User Page, Messages y Notifications.',
        'Puente nativo opcional para obtener identidad de la cuenta Wii U y pasarela PHP para representar y almacenar en caché imágenes Mii.',
        'Estructura modular de cliente, endpoints PHP y pruebas de regresión para seguir ampliando el prototipo.'
      ],
      facts: ['HTML / CSS', 'JavaScript ES5', 'PHP', 'C++ / Aroma', 'Legacy WebKit'],
      note: 'Varias secciones sociales siguen en modo demostración: el Feed usa publicaciones de muestra, Messages es de solo lectura y las APIs sociales en vivo continúan pendientes. La ruta de identidad y renderizado Mii requiere configurar su entorno auxiliar.'
    }
  };
  // LIVE REACTION and the programmer tile open Makii's public presentation.
  // The private customer account is accessed separately from the main menu.
  (function bindLiveReactionProfileEntry() {
    var trigger = $('#globeLiveReaction');
    if (!trigger) return;
    function openProfile() { openDeveloperProfilePage(trigger); }
    trigger.addEventListener('click', openProfile);
    trigger.addEventListener('keydown', function (event) {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      openProfile();
    });
  })();

  // Wii News Channel-inspired hands-free project presentation.
  var projectSlideshow = {
    active: false, playing: false, complete: false, index: 0, timer: 0,
    duration: 8000, remaining: 8000, startedAt: 0, resumeAfterProjector: false
  };

  function isProjectSlideshowActive() { return !!projectSlideshow.active; }

  function setSlideshowStatus(text) {
    var status = $('#globeSlideshowStatus');
    if (status) status.textContent = text;
  }

  function updateSlideshowPlayButton() {
    var button = $('#globeSlideshowPlay');
    if (!button) return;
    if (projectSlideshow.complete) {
      button.innerHTML = '↻ <span>REPETIR</span>';
      button.setAttribute('aria-label', 'Repetir presentación');
    } else if (projectSlideshow.playing) {
      button.innerHTML = 'Ⅱ <span>PAUSAR</span>';
      button.setAttribute('aria-label', 'Pausar presentación');
    } else {
      button.innerHTML = '▶ <span>REANUDAR</span>';
      button.setAttribute('aria-label', 'Reanudar presentación');
    }
  }

  function clearSlideshowTimer() {
    if (projectSlideshow.timer) window.clearTimeout(projectSlideshow.timer);
    projectSlideshow.timer = 0;
  }

  function resetSlideshowProgress(width, animateFor) {
    var fill = $('#globeSlideshowProgress');
    if (!fill) return;
    fill.style.transition = 'none';
    fill.style.width = (width || 0) + '%';
    if (animateFor > 0) {
      void fill.offsetWidth;
      fill.style.transition = 'width ' + animateFor + 'ms linear';
      fill.style.width = '100%';
    }
  }

  function scheduleSlideshowAdvance(delay) {
    clearSlideshowTimer();
    if (!projectSlideshow.active || !projectSlideshow.playing) return;
    var wait = Math.max(0, Number(delay) || projectSlideshow.duration);
    projectSlideshow.remaining = wait;
    projectSlideshow.startedAt = Date.now();
    resetSlideshowProgress(projectSlideshow.duration ? Math.max(0, Math.min(100, (1 - wait / projectSlideshow.duration) * 100)) : 0, wait);
    projectSlideshow.timer = window.setTimeout(function () {
      projectSlideshow.timer = 0;
      if (projectSlideshow.index < Object.keys(worldProjects).length - 1) {
        showProjectSlideshowSlide(projectSlideshow.index + 1, true);
      } else {
        projectSlideshow.playing = false;
        projectSlideshow.complete = true;
        projectSlideshow.remaining = 0;
        updateSlideshowPlayButton();
        setSlideshowStatus('PRESENTACIÓN COMPLETADA · 03 / 03');
        resetSlideshowProgress(100, 0);
      }
    }, wait);
  }

  function pauseProjectSlideshow() {
    if (!projectSlideshow.active || !projectSlideshow.playing) return;
    var elapsed = Math.max(0, Date.now() - projectSlideshow.startedAt);
    projectSlideshow.remaining = Math.max(0, projectSlideshow.remaining - elapsed);
    clearSlideshowTimer();
    projectSlideshow.playing = false;
    projectSlideshow.startedAt = 0;
    var fraction = projectSlideshow.duration ? 1 - (projectSlideshow.remaining / projectSlideshow.duration) : 0;
    resetSlideshowProgress(Math.max(0, Math.min(100, fraction * 100)), 0);
    updateSlideshowPlayButton();
    setSlideshowStatus('PRESENTACIÓN EN PAUSA');
  }

  function resumeProjectSlideshow() {
    if (!projectSlideshow.active) return;
    if (projectSlideshow.complete) {
      projectSlideshow.index = 0;
      showProjectSlideshowSlide(0, true);
      return;
    }
    if (projectSlideshow.playing) return;
    projectSlideshow.playing = true;
    updateSlideshowPlayButton();
    setSlideshowStatus('REPRODUCIENDO · CAMBIO AUTOMÁTICO');
    scheduleSlideshowAdvance(projectSlideshow.remaining || projectSlideshow.duration);
  }

  function updateSlideshowMedia(data, item) {
    var image = $('#globeSlideshowImage');
    var placeholder = $('#globeSlideshowNoImage');
    var caption = $('#globeSlideshowMediaCaption');
    if (data.preview) {
      image.src = data.preview;
      image.alt = data.previewAlt || ('Vista previa de ' + item.title);
      image.hidden = false;
      placeholder.hidden = true;
      if (caption) caption.textContent = 'REGISTRO VISUAL / ' + item.index;
    } else {
      image.removeAttribute('src');
      image.alt = '';
      image.hidden = true;
      placeholder.hidden = false;
      if (caption) caption.textContent = 'ARCHIVO DE PROYECTO / SIN CAPTURA';
    }
  }

  function showProjectSlideshowSlide(index, continuePlaying) {
    var ids = Object.keys(worldProjects);
    if (!ids.length) return;
    var nextIndex = Math.max(0, Math.min(ids.length - 1, Number(index) || 0));
    var id = ids[nextIndex];
    var item = worldProjects[id];
    var data = projectData[item.projectId];
    if (!item || !data) return;

    projectSlideshow.index = nextIndex;
    projectSlideshow.complete = false;
    var count = $('#globeSlideshowCount');
    var indexLabel = $('#globeSlideshowIndex');
    var countryLabel = $('#globeSlideshowCountry');
    var title = $('#globeSlideshowTitle');
    var summary = $('#globeSlideshowSummary');
    if (count) count.textContent = ('0' + (nextIndex + 1)).slice(-2) + ' / ' + ('0' + ids.length).slice(-2);
    if (indexLabel) indexLabel.textContent = 'PROJECT ' + item.index;
    if (countryLabel) countryLabel.textContent = countryNameFromCode(item.countryCodeFallback).toUpperCase();
    var countryFlag = $('#globeSlideshowFlag');
    if (countryFlag) {
      countryFlag.src = 'assets/flags/' + item.countryCodeFallback + '.png';
      countryFlag.alt = 'Bandera de ' + countryNameFromCode(item.countryCodeFallback);
      countryFlag.hidden = !item.countryCodeFallback;
    }
    if (title) title.textContent = data.title || item.title;
    if (summary) summary.textContent = data.summary || item.detail;
    updateSlideshowMedia(data, item);

    // Reuse the same project-focus routine as paper selection, but do not open the dossier.
    selectWorldProject(id, false, true);
    updateSlideshowPlayButton();
    if (continuePlaying) {
      projectSlideshow.playing = true;
      projectSlideshow.remaining = projectSlideshow.duration;
      setSlideshowStatus('REPRODUCIENDO · ' + (nextIndex + 1) + ' DE ' + ids.length);
      scheduleSlideshowAdvance(projectSlideshow.duration);
    } else {
      projectSlideshow.playing = false;
      projectSlideshow.remaining = projectSlideshow.duration;
      clearSlideshowTimer();
      resetSlideshowProgress(0, 0);
      setSlideshowStatus('EN PAUSA · ' + (nextIndex + 1) + ' DE ' + ids.length);
      updateSlideshowPlayButton();
    }
  }

  function startProjectSlideshow() {
    var panel = $('#globeSlideshow');
    var grid = $('.globe-modal-grid');
    var scene = $('.globe-scene');
    var list = $('.world-project-list');
    if (!panel || $('#projectorCard.is-projecting')) return;
    closeProjectChoice();
    if (list) list.classList.add('is-collapsed');
    if (grid) grid.classList.add('is-slideshow-mode');
    if (scene) scene.classList.add('is-slideshow-active');
    var globe = $('#globeModal');
    if (globe) globe.classList.add('slideshow-open');
    panel.hidden = false;
    panel.setAttribute('aria-hidden', 'false');
    panel.classList.add('is-active');
    projectSlideshow.active = true;
    projectSlideshow.complete = false;
    projectSlideshow.playing = true;
    projectSlideshow.index = 0;
    projectSlideshow.remaining = projectSlideshow.duration;
    var button = $('#globeSlideshowLaunch');
    if (button) { button.classList.add('is-active'); button.setAttribute('aria-pressed', 'true'); }
    setSlideshowStatus('PREPARANDO RECORRIDO · 01 / ' + Object.keys(worldProjects).length);
    updateSlideshowPlayButton();
    showProjectSlideshowSlide(0, true);
  }

  function stopProjectSlideshow(fromModalClose) {
    if (!projectSlideshow.active) return;
    clearSlideshowTimer();
    projectSlideshow.active = false;
    projectSlideshow.playing = false;
    projectSlideshow.complete = false;
    projectSlideshow.startedAt = 0;
    projectSlideshow.resumeAfterProjector = false;
    var panel = $('#globeSlideshow');
    var grid = $('.globe-modal-grid');
    var scene = $('.globe-scene');
    if (panel) {
      panel.classList.remove('is-active');
      panel.setAttribute('aria-hidden', 'true');
      panel.hidden = true;
    }
    if (grid) grid.classList.remove('is-slideshow-mode');
    if (scene) scene.classList.remove('is-slideshow-active');
    var globe = $('#globeModal');
    if (globe) globe.classList.remove('slideshow-open');
    var button = $('#globeSlideshowLaunch');
    if (button) { button.classList.remove('is-active'); button.setAttribute('aria-pressed', 'false'); }
    if (!fromModalClose) setSlideshowStatus('PRESENTACIÓN DETENIDA');
  }

  function toggleProjectSlideshow(button) {
    if (projectSlideshow.active) {
      if (projectSlideshow.complete) {
        projectSlideshow.complete = false;
        projectSlideshow.index = 0;
        projectSlideshow.playing = true;
        showProjectSlideshowSlide(0, true);
      } else {
        stopProjectSlideshow();
      }
      return;
    }
    startProjectSlideshow();
  }

  function moveProjectSlideshow(direction) {
    if (!projectSlideshow.active) return;
    var ids = Object.keys(worldProjects);
    var nextIndex = projectSlideshow.index + direction;
    if (nextIndex < 0) nextIndex = 0;
    if (nextIndex >= ids.length) {
      projectSlideshow.complete = true;
      projectSlideshow.playing = false;
      clearSlideshowTimer();
      projectSlideshow.remaining = 0;
      resetSlideshowProgress(100, 0);
      updateSlideshowPlayButton();
      setSlideshowStatus('PRESENTACIÓN COMPLETADA · ' + ids.length + ' / ' + ids.length);
      return;
    }
    var continuePlaying = projectSlideshow.playing || projectSlideshow.complete;
    clearSlideshowTimer();
    showProjectSlideshowSlide(nextIndex, continuePlaying);
  }

  function openCurrentSlideshowProject() {
    if (!projectSlideshow.active) return;
    var ids = Object.keys(worldProjects);
    var item = worldProjects[ids[projectSlideshow.index]];
    if (!item) return;
    projectSlideshow.resumeAfterProjector = projectSlideshow.playing;
    if (projectSlideshow.playing) pauseProjectSlideshow();
    window.dispatchEvent(new CustomEvent('makii:projector-open', { detail: { id: ids[projectSlideshow.index], projectId: item.projectId } }));
  }

  function toggleProjectSlideshowPlayback() {
    if (!projectSlideshow.active) return;
    if (projectSlideshow.complete) {
      projectSlideshow.complete = false;
      projectSlideshow.index = 0;
      projectSlideshow.playing = true;
      showProjectSlideshowSlide(0, true);
    } else if (projectSlideshow.playing) {
      pauseProjectSlideshow();
    } else {
      resumeProjectSlideshow();
    }
  }

  (function initProjectSlideshow() {
    var launcher = $('#globeSlideshowLaunch');
    var previous = $('#globeSlideshowPrevious');
    var next = $('#globeSlideshowNext');
    var play = $('#globeSlideshowPlay');
    var open = $('#globeSlideshowOpen');
    if (launcher) launcher.addEventListener('click', function (event) {
      event.preventDefault();
      toggleProjectSlideshow(launcher);
    });
    if (previous) previous.addEventListener('click', function () { moveProjectSlideshow(-1); });
    if (next) next.addEventListener('click', function () { moveProjectSlideshow(1); });
    if (play) play.addEventListener('click', toggleProjectSlideshowPlayback);
    if (open) open.addEventListener('click', openCurrentSlideshowProject);
    document.addEventListener('keydown', function (event) {
      if (!projectSlideshow.active || $('#globeModal').classList.contains('hidden') || $('#projectorCard.is-projecting')) return;
      var target = event.target;
      if (target && /INPUT|TEXTAREA|SELECT/.test(target.tagName)) return;
      if (event.key === 'ArrowLeft') { moveProjectSlideshow(-1); event.preventDefault(); }
      else if (event.key === 'ArrowRight') { moveProjectSlideshow(1); event.preventDefault(); }
      else if (event.key === ' ' || event.code === 'Space') { toggleProjectSlideshowPlayback(); event.preventDefault(); }
      else if (event.key === 'Enter') { openCurrentSlideshowProject(); event.preventDefault(); }
    });
    window.addEventListener('makii:projector-card-closed', function () {
      if (!projectSlideshow.active || !projectSlideshow.resumeAfterProjector || $('#globeModal').classList.contains('hidden')) return;
      projectSlideshow.resumeAfterProjector = false;
      resumeProjectSlideshow();
    });
  })();

  window.MakiiProjectSlideshow = {
    start: startProjectSlideshow, stop: stopProjectSlideshow, pause: pauseProjectSlideshow,
    resume: resumeProjectSlideshow, next: function () { moveProjectSlideshow(1); },
    previous: function () { moveProjectSlideshow(-1); }, isActive: isProjectSlideshowActive
  };

  // Lightweight holographic work projection linked to the selected floating paper.
  (function initProjectorCard() {
    var card = $('#projectorCard');
    var content = $('#projectorCardContent');
    var title = $('#projectorCardTitle');
    var globeModal = $('#globeModal');
    var scene = $('.globe-scene');
    var beams = $('#projectorBeams');
    var beamSoft = $('#projectorBeamSoft');
    var beamCore = $('#projectorBeamCore');
    var beamOrigin = $('#projectorBeamOrigin');
    var closeButton = $('#projectorClose');
    var projectorFrame = 0;
    var lastProjectorFrame = 0;
    var projectorActive = false;


    function drawProjectorLink() {
      if (!projectorActive || !card || card.hidden) return;
      projectorFrame = window.requestAnimationFrame(drawProjectorLink);
      var now = performance.now();
      if (now - lastProjectorFrame < 48) return;
      lastProjectorFrame = now;
      var point = window.MakiiEarth3D && typeof window.MakiiEarth3D.getProjectScreenPosition === 'function'
        ? window.MakiiEarth3D.getProjectScreenPosition(activeWorldProject) : null;
      if (!point || !scene || !beams) { if (beams) beams.classList.remove('is-linked'); return; }
      var sceneRect = scene.getBoundingClientRect();
      var cardRect = card.getBoundingClientRect();
      var endX = cardRect.left - sceneRect.left + 2;
      var endY = cardRect.top - sceneRect.top + Math.min(58, cardRect.height * 0.22);
      var midX = point.x + (endX - point.x) * 0.54;
      var midY = point.y + (endY - point.y) * 0.18;
      var path = 'M ' + point.x.toFixed(1) + ' ' + point.y.toFixed(1) + ' Q ' + midX.toFixed(1) + ' ' + midY.toFixed(1) + ' ' + endX.toFixed(1) + ' ' + endY.toFixed(1);
      beamSoft.setAttribute('d', path); beamCore.setAttribute('d', path);
      beamOrigin.setAttribute('cx', point.x.toFixed(1)); beamOrigin.setAttribute('cy', point.y.toFixed(1));
      beams.classList.add('is-linked');
    }

    function makeProjectorIcon(kind) {
      var paths = {
        overview: 'M4 5.5h16v13H4z M8 9h8 M8 12h8 M8 15h5',
        features: 'm12 3 1.7 5.3L19 10l-5.3 1.7L12 17l-1.7-5.3L5 10l5.3-1.7L12 3z M19 16v5 M16.5 18.5h5',
        tech: 'm8 7-5 5 5 5 M16 7l5 5-5 5 M14 5l-4 14',
        note: 'M5 4.5h14v15H5z M8 9h8 M8 12h8 M8 15h5',
        preview: 'M3.5 5.5h17v13h-17z M7 15l3.2-3.4 2.5 2.3 2.1-2 3.7 3.1'
      };
      var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('class', 'projector-detail-icon');
      svg.setAttribute('viewBox', '0 0 24 24');
      svg.setAttribute('aria-hidden', 'true');
      svg.setAttribute('focusable', 'false');
      var path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', paths[kind] || paths.overview);
      svg.appendChild(path);
      return svg;
    }

    function makeProjectorSectionHeading(kind, label, code) {
      var heading = document.createElement('div');
      heading.className = 'projector-detail-heading';
      heading.appendChild(makeProjectorIcon(kind));
      var titleText = document.createElement('span');
      titleText.textContent = label;
      heading.appendChild(titleText);
      if (code) {
        var codeText = document.createElement('small');
        codeText.textContent = code;
        heading.appendChild(codeText);
      }
      return heading;
    }

    function makeProjectorFact(fact) {
      var item = document.createElement('li');
      var check = document.createElement('span');
      check.className = 'projector-feature-check';
      check.setAttribute('aria-hidden', 'true');
      check.textContent = '✓';
      var copy = document.createElement('span');
      copy.textContent = fact;
      item.appendChild(check);
      item.appendChild(copy);
      return item;
    }

    function getProjectorTechIcons(facts) {
      var keys = [];
      (facts || []).forEach(function (fact) {
        var label = String(fact || '').toLowerCase();
        var matches = [];
        if (label.indexOf('html') !== -1) matches.push('html5');
        if (label.indexOf('css') !== -1) matches.push('css3');
        if (label.indexOf('javascript') !== -1) matches.push('javascript');
        if (label.indexOf('firebase') !== -1 || label.indexOf('firestore') !== -1 || label.indexOf('realtime database') !== -1) matches.push('firebase');
        if (label.indexOf('php') !== -1) matches.push('php');
        if (label.indexOf('c++') !== -1 || label.indexOf('aroma') !== -1) matches.push('cpp');
        if (label.indexOf('webkit') !== -1) matches.push('webkit');
        matches.forEach(function (key) { if (keys.indexOf(key) === -1) keys.push(key); });
      });
      return keys;
    }

    function makeProjectorTechIcon(key) {
      var names = {
        html5: 'HTML5', css3: 'CSS3', javascript: 'JavaScript',
        firebase: 'Firebase', php: 'PHP', cpp: 'C++', webkit: 'Legacy WebKit'
      };
      var image = document.createElement('img');
      image.className = 'projector-tech-logo';
      image.src = 'assets/technology-icons/' + key + '.png';
      image.alt = names[key] || 'Tecnología';
      image.title = names[key] || 'Tecnología';
      image.loading = 'eager';
      image.decoding = 'async';
      image.draggable = false;
      return image;
    }

    function openProjector(item, data) {
      if (!card || !content || !item || !data) return;
      content.innerHTML = '';
      if (title) title.textContent = data.title || item.title || 'Proyecto';

      if (data.preview) {
        var figure = document.createElement('figure');
        figure.className = 'projector-preview-figure';
        var preview = document.createElement('img');
        preview.className = 'projector-project-preview';
        preview.src = data.preview;
        preview.alt = data.previewAlt || ('Vista previa de ' + (data.title || item.title || 'proyecto'));
        preview.loading = 'eager';
        figure.appendChild(preview);
        var caption = document.createElement('figcaption');
        caption.appendChild(makeProjectorIcon('preview'));
        var captionText = document.createElement('span');
        captionText.textContent = 'REGISTRO VISUAL / ' + (item.index || 'PROJECT');
        caption.appendChild(captionText);
        figure.appendChild(caption);
        content.appendChild(figure);
      }

      var summaryBlock = document.createElement('section');
      summaryBlock.className = 'projector-detail-block projector-detail-summary';
      summaryBlock.appendChild(makeProjectorSectionHeading('overview', 'SOBRE EL PROYECTO', 'OVERVIEW'));
      var summary = document.createElement('p');
      summary.className = 'projector-detail-copy';
      summary.textContent = data.summary || '';
      summaryBlock.appendChild(summary);
      content.appendChild(summaryBlock);

      if (Array.isArray(data.features) && data.features.length) {
        var featuresBlock = document.createElement('section');
        featuresBlock.className = 'projector-detail-block projector-detail-features';
        featuresBlock.appendChild(makeProjectorSectionHeading('features', 'QUÉ INCLUYE'));
        var featureList = document.createElement('ul');
        featureList.className = 'projector-feature-list';
        data.features.forEach(function (fact) { featureList.appendChild(makeProjectorFact(fact)); });
        featuresBlock.appendChild(featureList);
        content.appendChild(featuresBlock);
      }

      var techBlock = document.createElement('section');
      techBlock.className = 'projector-detail-block projector-detail-technologies';
      techBlock.appendChild(makeProjectorSectionHeading('tech', 'TECNOLOGÍAS'));
      var techList = document.createElement('div');
      techList.className = 'projector-detail-tech-list';
      techList.setAttribute('role', 'list');
      getProjectorTechIcons(data.facts || []).forEach(function (key) {
        var logoItem = document.createElement('span');
        logoItem.className = 'projector-detail-tech-logo-item';
        logoItem.setAttribute('role', 'listitem');
        logoItem.appendChild(makeProjectorTechIcon(key));
        techList.appendChild(logoItem);
      });
      techBlock.appendChild(techList);
      content.appendChild(techBlock);

      if (data.note) {
        var note = document.createElement('aside');
        note.className = 'projector-detail-note';
        var noteCopy = document.createElement('p');
        noteCopy.textContent = data.note;
        note.appendChild(noteCopy);
        content.appendChild(note);
      }

      card.classList.add('is-project-detail');
      card.classList.remove('is-projecting', 'is-visible');
      card.setAttribute('aria-hidden', 'false'); card.hidden = false;
      if (beams) beams.classList.remove('is-linked');
      void card.offsetWidth;
      card.classList.add('is-projecting');
      if (globeModal) globeModal.classList.add('projector-open');
      // Freeze Earth input while this work card is visible. Its automatic
      // country-facing selection animation is already underway and may finish.
      if (window.MakiiEarth3D && typeof window.MakiiEarth3D.setProjectorCardLocked === 'function') {
        window.MakiiEarth3D.setProjectorCardLocked(true);
      }
      projectorActive = true;
      if (projectorFrame) cancelAnimationFrame(projectorFrame);
      projectorFrame = requestAnimationFrame(drawProjectorLink);
    }

    function closeProjector(restoreGlobeFocus) {
      // Make teardown idempotent: multiple close signals must not repeat DOM,
      // slideshow, focus or event work after the projector is already closed.
      if (!card || (!projectorActive && card.hidden)) return;
      // Restore Earth navigation without changing its current orientation or zoom.
      if (window.MakiiEarth3D && typeof window.MakiiEarth3D.setProjectorCardLocked === 'function') {
        window.MakiiEarth3D.setProjectorCardLocked(false);
      }
      projectorActive = false;
      if (projectorFrame) cancelAnimationFrame(projectorFrame);
      projectorFrame = 0;
      card.classList.remove('is-projecting', 'is-visible', 'is-project-detail');
      if (title) title.textContent = '';
      if (globeModal) globeModal.classList.remove('projector-open');
      card.setAttribute('aria-hidden', 'true'); card.hidden = true;
      if (beams) beams.classList.remove('is-linked');

      // Closing the X transfers keyboard focus back to the 3D canvas.
      // This restores arrow-key globe controls without changing its view,
      // camera distance, selection, or rotation. Programmatic modal cleanup
      // deliberately does not steal focus from the next dialog/page.
      if (restoreGlobeFocus && window.MakiiEarth3D && typeof window.MakiiEarth3D.focusControls === 'function') {
        window.MakiiEarth3D.focusControls();
      }
      window.dispatchEvent(new CustomEvent('makii:projector-card-closed'));
    }
    if (closeButton) closeButton.addEventListener('click', function () { closeProjector(true); });
    window.addEventListener('makii:projector-open', function (event) {
      var detail = event && event.detail || {};
      var item = worldProjects[detail.id]; var data = projectData[detail.projectId];
      if (item && data) openProjector(item, data);
    });
    window.addEventListener('makii:projector-close', function () { closeProjector(false); });
    window.addEventListener('makii:project-marker-select', function (event) {
      var ids = event && event.detail && event.detail.projectIds || [];
      if (ids.length > 1) closeProjector();
    });
  })();

  function showProject(id) {
    var project = projectData[id];
    if (!project) return;
    $('#projectModalTitle').textContent = project.title;
    var content = $('#projectModalContent');
    content.innerHTML = '';
    var label = document.createElement('span');
    label.className = 'section-eyebrow';
    label.textContent = project.label;
    var heading = document.createElement('h3');
    heading.textContent = project.title;
    var paragraph = document.createElement('p');
    paragraph.textContent = project.summary;
    var tags = document.createElement('div');
    tags.className = 'tech-tags';
    project.facts.forEach(function (fact) {
      var tag = document.createElement('span');
      tag.className = 'tech-pill';
      var normalizedFact = fact.toLowerCase();
      var iconId = normalizedFact.indexOf('html') !== -1 ? 'tech-html' :
        (normalizedFact.indexOf('css') !== -1 ? 'tech-css' :
        (normalizedFact.indexOf('javascript') !== -1 ? 'tech-js' :
        (normalizedFact.indexOf('firebase') !== -1 || normalizedFact.indexOf('database') !== -1 ? 'tech-firebase' : '')));
      if (iconId) {
        var techIcon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        techIcon.setAttribute('class', 'tech-pill-logo');
        techIcon.setAttribute('aria-hidden', 'true');
        var useIcon = document.createElementNS('http://www.w3.org/2000/svg', 'use');
        useIcon.setAttribute('href', '#' + iconId);
        techIcon.appendChild(useIcon);
        tag.appendChild(techIcon);
      } else {
        tag.classList.add('tech-pill-neutral');
      }
      var tagText = document.createElement('span');
      tagText.textContent = fact;
      tag.appendChild(tagText);
      tags.appendChild(tag);
    });
    content.appendChild(label);
    content.appendChild(heading);
    content.appendChild(paragraph);
    content.appendChild(tags);
    openModal('projectModal');
  }
  // Holographic help center: topic navigation and guidance grounded in current portal features.
  (function initHelpCenter() {
    var helpModal = $('#helpModal');
    var menuScreen = $('#helpMenuScreen');
    var articleScreen = $('#helpArticleScreen');
    var backButton = $('#helpBackButton');
    var topicButtons = $$('[data-help-topic]', helpModal || document);
    var kicker = $('#helpArticleKicker');
    var title = $('#helpArticleTitle');
    var intro = $('#helpArticleIntro');
    var steps = $('#helpArticleSteps');
    var note = $('#helpArticleNote');
    var status = $('#helpArticleStatus');
    if (!helpModal || !menuScreen || !articleScreen || !backButton || !topicButtons.length || !kicker || !title || !intro || !steps || !note || !status) return;

    var articleIcon = $('#helpArticleIcon');
    var helpTopics = {
      globe: {
        icon: 'i-globe', kicker: 'GUIDE 01 / PROJECT WORLD', title: 'Explora Globe Mode',
        intro: 'Globe Mode convierte el portafolio en un atlas 3D interactivo. Puedes recorrer la superficie terrestre, reconocer países y descubrir dónde están registrados los proyectos.',
        status: 'MODO ACTIVO', pending: false,
        steps: [
          'Abre Globe Mode desde el mosaico principal “Explora mi espacio”.',
          'Observa las fronteras internacionales dibujadas sobre la Tierra: cada línea sigue la superficie del planeta.',
          'Los marcadores de papel señalan proyectos registrados. Al seleccionar uno, el sistema orienta el país y destaca su territorio.',
          'Cuando una región contiene más de un trabajo, aparece un selector para elegir cuál quieres consultar.'
        ],
        stepIcons: ['i-globe', 'i-map', 'i-pin', 'i-grid'],
        note: 'Las coordenadas del portafolio son ubicaciones de referencia configuradas para presentar los proyectos. No indican la posición del visitante ni una dirección privada.'
      },
      controls: {
        icon: 'i-mouse', kicker: 'GUIDE 02 / EARTH CONTROLS', title: 'Controla la Tierra',
        intro: 'La navegación utiliza dos movimientos geográficos independientes. La cámara mantiene su orientación general; el planeta no hace giros laterales ni “volteretas”.',
        status: 'CONTROLES ACTIVOS', pending: false,
        steps: [
          'Arrastra horizontalmente para recorrer los 360° de longitud y dar la vuelta completa al planeta.',
          'Arrastra verticalmente para viajar entre el Polo Norte (+90°) y el Polo Sur (−90°): el recorrido total es de 180°.',
          'Al llegar a cualquiera de los polos, el movimiento vertical se detiene allí. Puedes alejarte del límite o seguir girando horizontalmente.',
          'También puedes usar ← y → para longitud, y ↑ y ↓ para latitud. Las teclas + y − ajustan el zoom; Home restaura la vista general.'
        ],
        stepIcons: ['i-mouse', 'i-map', 'i-globe', 'i-keyboard'],
        note: 'Suelta el mouse para dejar que actúe la inercia. La velocidad se reduce gradualmente; no hace falta mantener presionado el botón.'
      },
      zoom: {
        icon: 'i-zoom-in', kicker: 'GUIDE 03 / CAMERA & ZOOM', title: 'Zoom y enfoque',
        intro: 'El zoom te permite pasar de una vista mundial a una región concreta. En el acercamiento final, la cámara ajusta el encuadre para que el área observada quede más centrada y de frente.',
        status: 'ZOOM DISPONIBLE', pending: false,
        steps: [
          'Usa la rueda del mouse o los botones “Acercar” y “Alejar” de la barra de Globe Mode.',
          'En pantallas táctiles, separa dos dedos para acercarte y júntalos para alejarte.',
          'Al hacer el último acercamiento, el encuadre se desplaza hacia la zona bajo el cursor o el centro del gesto; no manda la cámara al lado opuesto de la Tierra.',
          'Al seleccionar un proyecto, la cámara también centra su país para mostrarlo de frente. Puedes recuperar la vista general con Home o el botón correspondiente.'
        ],
        stepIcons: ['i-zoom-in', 'i-mouse', 'i-pin', 'i-globe'],
        note: 'El zoom modifica la distancia y el encuadre de la cámara. La rotación geográfica de la Tierra sigue teniendo sus propios controles.'
      },
      countries: {
        icon: 'i-map', kicker: 'GUIDE 04 / COUNTRY ATLAS', title: 'Países y fronteras',
        intro: 'El globo incluye una capa de fronteras geográficas. Las líneas están colocadas sobre la superficie terrestre para que acompañen la rotación y el relieve visual de la esfera.',
        status: 'MAPA DISPONIBLE', pending: false,
        steps: [
          'Las líneas cian representan límites territoriales incluidos en la capa geográfica del portal.',
          'Al enfocar un proyecto, su país se diferencia con un contorno más brillante y un relleno translúcido.',
          'Rota la Tierra para seguir las fronteras alrededor del planeta; no son etiquetas flotantes pegadas a la pantalla.',
          'La bandera que aparece en el Slide Show identifica el país asociado al proyecto que se está presentando.'
        ],
        stepIcons: ['i-map', 'i-pin', 'i-globe', 'i-flag'],
        note: 'Las fronteras dependen de la precisión y cobertura del conjunto cartográfico integrado. Las divisiones disputadas o territorios especiales pueden variar entre fuentes geográficas.'
      },
      regions: {
        icon: 'i-grid', kicker: 'GUIDE 05 / REGIONAL PROJECTS', title: 'Varios proyectos por país',
        intro: 'Un mismo país puede tener varios trabajos registrados. En vez de abrir una ficha distinta o perderte entre marcadores, Globe Mode muestra un selector regional.',
        status: 'SELECTOR ACTIVO', pending: false,
        steps: [
          'Selecciona un marcador situado en una región con dos o más proyectos.',
          'Aparecerá una ventana de selección con los trabajos registrados en ese país.',
          'Elige Makiiverse o WUT-Miiverse para Japón. Cada opción conserva su propio contenido y ficha.',
          'Después de elegir, el selector se cierra y se abre el mismo proyector utilizado para cualquier otro proyecto.'
        ],
        stepIcons: ['i-pin', 'i-grid', 'i-folder', 'i-file'],
        note: 'El selector agrupa proyectos por país, por lo que seguirá disponible aunque los marcadores físicos se separen al acercar el zoom.'
      },
      slideshow: {
        icon: 'i-play', kicker: 'GUIDE 06 / PROJECT SLIDE SHOW', title: 'Project Slide Show',
        intro: 'El Slide Show presenta los trabajos como un recorrido editorial inspirado en el Wii News Channel. La Tierra se orienta a cada país mientras aparece la imagen, el título y el resumen del proyecto.',
        status: 'PRESENTACIÓN ACTIVA', pending: false,
        steps: [
          'Pulsa “Slide show” en la barra superior para iniciar la secuencia automática de los proyectos.',
          'Cada proyecto se muestra durante aproximadamente ocho segundos antes de avanzar al siguiente.',
          'Usa Anterior y Siguiente para recorrerlos manualmente. Pulsa Pausar o Reanudar para controlar el avance.',
          'Pulsa “Abrir proyecto” o Enter para consultar la ficha completa. Si la presentación estaba reproduciéndose, se pausará y continuará al cerrar la ficha.',
          'Al llegar al último trabajo, la presentación se detiene. Pulsa Repetir para empezar otra vez.'
        ],
        stepIcons: ['i-play', 'i-clock', 'i-repeat', 'i-file', 'i-repeat'],
        note: 'También puedes usar ← y → para cambiar de trabajo y la barra espaciadora para pausar o reanudar mientras el Slide Show está activo.'
      },
      projector: {
        icon: 'i-file', kicker: 'GUIDE 07 / PROJECT DOSSIER', title: 'Fichas de proyecto',
        intro: 'Cada trabajo se presenta en un expediente holográfico compartido. La estructura y el diseño son los mismos; solo cambian el nombre, la captura, la descripción, las funciones y las tecnologías.',
        status: 'PROYECTOR ACTIVO', pending: false,
        steps: [
          'Selecciona el papel de un proyecto en la Tierra o utiliza “Abrir proyecto” desde el Slide Show.',
          'El país queda centrado y el proyector muestra el expediente correspondiente.',
          'Mientras la ficha está abierta, la Tierra queda bloqueada para evitar movimientos accidentales mientras lees.',
          'Cierra la ficha con su botón de cierre. Se recuperan los controles del globo y se conserva la orientación y el zoom.'
        ],
        stepIcons: ['i-pin', 'i-globe', 'i-shield-check', 'i-repeat'],
        note: 'El bloqueo afecta la navegación del globo mientras el expediente está visible; no elimina ni reinicia el estado de la Tierra.'
      },
      profile: {
        icon: 'i-user', kicker: 'GUIDE 08 / MAKII PROFILE', title: 'Perfil de Makii',
        intro: 'LIVE REACTION abre la presentación pública de Makii. El acceso al perfil privado de cliente se encuentra en el menú principal, en “Perfil de usuario”.',
        status: 'ACCESO DISPONIBLE', pending: false,
        steps: [
          'Selecciona la mascota holográfica LIVE REACTION que aparece junto al globo.',
          'Se abrirá la presentación de Makii encima de Globe Mode, sin cerrar ni reiniciar la Tierra.',
          'Para iniciar sesión, consultar tus EXP o adjuntar trabajos, vuelve al menú principal y abre “Perfil de usuario”.'
        ],
        stepIcons: ['i-user', 'i-home', 'i-grid'],
        note: 'La presentación de Makii es pública. El área privada de clientes usa un acceso independiente y muestra únicamente la información de la cuenta autenticada.'
      },
      visibility: {
        icon: 'i-shield-check', kicker: 'GUIDE 09 / PRIVACY & PUBLISHING', title: 'Privacidad y publicación',
        intro: 'El portafolio está pensado para presentar trabajos a visitantes. El contenido publicado en el sitio puede ser visible para cualquier persona que tenga acceso a la página.',
        status: 'INFORMACIÓN IMPORTANTE', pending: false,
        steps: [
          'Publica únicamente proyectos propios o trabajos para los que tengas autorización de mostrar imágenes y resultados.',
          'Revisa las capturas antes de subirlas y oculta nombres, correos, teléfonos, direcciones o datos internos.',
          'No incluyas contraseñas, claves API, credenciales ni enlaces a repositorios privados.',
          'Si el proyecto es confidencial, prepara una demostración con datos ficticios o utiliza imágenes autorizadas.'
        ],
        stepIcons: ['i-file', 'i-eye', 'i-shield-check', 'i-info'],
        note: 'Esta plantilla no incorpora permisos privados por proyecto ni controles de acceso de visitantes. Considera todo lo que agregues al sitio como material potencialmente público.'
      },
      music: {
        icon: 'i-music', kicker: 'GUIDE 10 / AUDIO SYSTEM', title: 'Música y audio',
        intro: 'El reproductor de música todavía no está integrado en esta versión del portal.',
        status: 'NO DISPONIBLE AÚN', pending: true,
        steps: [
          'Por ahora no hay selector de canciones ni controles de reproducción en Globe Mode.',
          'Tampoco se reproduce música de fondo desde el código actual.',
          'Cuando se incorpore el reproductor, esta guía explicará cómo cambiar de pista y ajustar el volumen.'
        ],
        stepIcons: ['i-music', 'i-info', 'i-help'],
        note: 'No estás pasando por alto ningún control: la función de audio aún no forma parte de esta versión.'
      }
    };

    function renderHelpTopic(topicId) {
      var topic = helpTopics[topicId];
      if (!topic) return;
      kicker.textContent = topic.kicker;
      title.textContent = topic.title;
      intro.textContent = topic.intro;
      status.textContent = topic.status;
      status.classList.toggle('is-pending', !!topic.pending);

      function makeHelpIcon(symbolId, className) {
        var span = document.createElement('span');
        span.className = className;
        span.setAttribute('aria-hidden', 'true');
        var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('class', 'icon');
        var use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
        use.setAttribute('href', '#' + (symbolId || 'i-info'));
        svg.appendChild(use);
        span.appendChild(svg);
        return span;
      }

      if (articleIcon) {
        while (articleIcon.firstChild) articleIcon.removeChild(articleIcon.firstChild);
        articleIcon.appendChild(makeHelpIcon(topic.icon, 'help-article-icon-inner').firstChild);
      }
      note.textContent = '';
      note.appendChild(makeHelpIcon('i-info', 'help-note-icon'));
      var noteCopy = document.createElement('span');
      noteCopy.className = 'help-note-copy';
      var noteLead = document.createElement('b');
      noteLead.textContent = 'Dato útil';
      var noteText = document.createElement('span');
      noteText.textContent = topic.note;
      noteCopy.appendChild(noteLead);
      noteCopy.appendChild(noteText);
      note.appendChild(noteCopy);
      while (steps.firstChild) steps.removeChild(steps.firstChild);
      topic.steps.forEach(function (stepText, index) {
        var item = document.createElement('li');
        var number = document.createElement('span');
        number.className = 'help-step-number';
        number.textContent = String(index + 1).padStart(2, '0');
        var stepIcon = makeHelpIcon(topic.stepIcons && topic.stepIcons[index] ? topic.stepIcons[index] : topic.icon, 'help-step-icon');
        var copy = document.createElement('span');
        copy.className = 'help-step-copy';
        copy.textContent = stepText;
        item.appendChild(number);
        item.appendChild(stepIcon);
        item.appendChild(copy);
        steps.appendChild(item);
      });
      topicButtons.forEach(function (button) {
        var selected = button.getAttribute('data-help-topic') === topicId;
        button.classList.toggle('is-selected', selected);
        button.setAttribute('aria-pressed', String(selected));
      });
    }

    function showTopicList() {
      articleScreen.hidden = true;
      menuScreen.hidden = false;
      helpModal.setAttribute('aria-labelledby', 'helpMenuTitle');
    }

    function showArticle(topicId) {
      renderHelpTopic(topicId);
      menuScreen.hidden = true;
      articleScreen.hidden = false;
      helpModal.setAttribute('aria-labelledby', 'helpArticleTitle');
      backButton.focus();
    }

    topicButtons.forEach(function (button) {
      button.addEventListener('click', function () {
        showArticle(button.getAttribute('data-help-topic'));
      });
    });
    backButton.addEventListener('click', showTopicList);
    showTopicList();
  })();

  // User preferences are local to this browser and never alter account or payment data.
  var reduceMotionSetting = $('#reduceMotionSetting');
  var visibleBordersSetting = $('#visibleBordersSetting');
  var externalLinksSetting = $('#externalLinksSetting');
  var residenceCountrySetting = $('#residenceCountrySetting');
  var preferenceKeys = {
    reduceMotion: 'makiiPortalReduceMotion',
    visibleBorders: 'makiiPortalVisibleBorders',
    externalLinks: 'makiiPortalExternalLinksNewTab',
    residenceCountry: 'makiiPortalResidenceCountry',
    ageDeclaration: 'makiiPortalAgeDeclaration'
  };
  function readPreference(key, defaultValue) {
    try {
      var stored = window.localStorage.getItem(key);
      return stored === null ? defaultValue : stored === 'true';
    } catch (storageError) {
      return defaultValue;
    }
  }
  function savePreference(key, enabled) {
    try {
      window.localStorage.setItem(key, enabled ? 'true' : 'false');
      return true;
    } catch (storageError) {
      toast('El ajuste se aplicó, pero el navegador no permitió guardarlo.');
      return false;
    }
  }
  function applyReduceMotion(enabled) {
    document.body.classList.toggle('reduce-motion-ui', enabled);
    if (reduceMotionSetting) reduceMotionSetting.checked = enabled;
  }
  function applyVisibleBorders(enabled) {
    document.body.classList.toggle('visible-borders-ui', enabled);
    if (visibleBordersSetting) visibleBordersSetting.checked = enabled;
  }
  function applyExternalLinkPreference(enabled) {
    if (externalLinksSetting) externalLinksSetting.checked = enabled;
    $$('a[href]').forEach(function (link) {
      var href = link.getAttribute('href') || '';
      if (/^(?:mailto:|tel:|sms:|#|javascript:)/i.test(href)) return;
      try {
        var url = new URL(href, window.location.href);
        if ((url.protocol === 'http:' || url.protocol === 'https:') && url.origin !== window.location.origin) {
          if (enabled) {
            link.setAttribute('target', '_blank');
            link.setAttribute('rel', 'noopener noreferrer');
          } else {
            link.removeAttribute('target');
          }
        }
      } catch (urlError) {
        // Leave malformed or unsupported URLs unchanged.
      }
    });
  }

  applyReduceMotion(readPreference(preferenceKeys.reduceMotion, false));
  applyVisibleBorders(readPreference(preferenceKeys.visibleBorders, false));
  applyExternalLinkPreference(readPreference(preferenceKeys.externalLinks, true));
  if (residenceCountrySetting) {
    try {
      var savedResidenceCountry = window.localStorage.getItem(preferenceKeys.residenceCountry) || '';
      var hasSavedCountry = Array.prototype.some.call(residenceCountrySetting.options, function (option) {
        return option.value === savedResidenceCountry;
      });
      if (hasSavedCountry) residenceCountrySetting.value = savedResidenceCountry;
    } catch (countryStorageError) {
      // The selector remains available for this session when local storage is blocked.
    }
    residenceCountrySetting.addEventListener('change', function () {
      try {
        if (residenceCountrySetting.value) window.localStorage.setItem(preferenceKeys.residenceCountry, residenceCountrySetting.value);
        else window.localStorage.removeItem(preferenceKeys.residenceCountry);
        toast(residenceCountrySetting.value ? 'Preferencia regional guardada en este navegador.' : 'Preferencia regional eliminada.');
      } catch (countryStorageError) {
        toast('El país se seleccionó, pero el navegador no permitió guardarlo.');
      }
    });
  }

  var ageDeclarationSummary = $('#ageDeclarationSummary');
  var settingsAgeDeclarationCheck = $('#settingsAgeDeclarationCheck');
  var saveAgeDeclarationButton = $('#saveAgeDeclarationButton');
  var settingsAgeFeedback = $('#settingsAgeFeedback');
  function hasAgeDeclaration() {
    try { return window.localStorage.getItem(preferenceKeys.ageDeclaration) === 'true'; }
    catch (ageStorageError) { return false; }
  }
  function updateAgeDeclarationUI() {
    var confirmed = hasAgeDeclaration();
    if (ageDeclarationSummary) ageDeclarationSummary.textContent = confirmed
      ? 'Declaración personal registrada en este navegador.'
      : 'Registra una declaración personal de edad.';
    if (settingsAgeDeclarationCheck) settingsAgeDeclarationCheck.checked = confirmed;
    if (saveAgeDeclarationButton) saveAgeDeclarationButton.textContent = confirmed ? 'Retirar declaración' : 'Guardar declaración';
    if (settingsAgeFeedback) settingsAgeFeedback.textContent = confirmed
      ? 'Tu declaración está registrada en este navegador. No es una verificación documental.'
      : '';
  }
  updateAgeDeclarationUI();
  if (saveAgeDeclarationButton) saveAgeDeclarationButton.addEventListener('click', function () {
    if (!settingsAgeDeclarationCheck) return;
    try {
      if (!settingsAgeDeclarationCheck.checked) {
        if (!hasAgeDeclaration()) {
          if (settingsAgeFeedback) settingsAgeFeedback.textContent = 'Marca la casilla para registrar tu declaración.';
          return;
        }
        window.localStorage.removeItem(preferenceKeys.ageDeclaration);
        updateAgeDeclarationUI();
        toast('Declaración personal retirada de este navegador.');
        return;
      }
      window.localStorage.setItem(preferenceKeys.ageDeclaration, 'true');
      updateAgeDeclarationUI();
      toast('Declaración personal registrada en este navegador.');
    } catch (ageStorageError) {
      if (settingsAgeFeedback) settingsAgeFeedback.textContent = 'El navegador no permitió actualizar la declaración.';
    }
  });

  if (reduceMotionSetting) reduceMotionSetting.addEventListener('change', function () {
    var enabled = reduceMotionSetting.checked;
    applyReduceMotion(enabled);
    if (savePreference(preferenceKeys.reduceMotion, enabled)) toast(enabled ? 'Animaciones reducidas.' : 'Animaciones activadas.');
  });
  if (visibleBordersSetting) visibleBordersSetting.addEventListener('change', function () {
    var enabled = visibleBordersSetting.checked;
    applyVisibleBorders(enabled);
    if (savePreference(preferenceKeys.visibleBorders, enabled)) toast(enabled ? 'Bordes más visibles activados.' : 'Bordes normales restaurados.');
  });
  if (externalLinksSetting) externalLinksSetting.addEventListener('change', function () {
    var enabled = externalLinksSetting.checked;
    applyExternalLinkPreference(enabled);
    if (savePreference(preferenceKeys.externalLinks, enabled)) toast(enabled ? 'Los enlaces externos abrirán en otra pestaña.' : 'Los enlaces externos abrirán en esta pestaña.');
  });

  var resetUserSettings = $('#resetUserSettings');
  if (resetUserSettings) resetUserSettings.addEventListener('click', function () {
    applyReduceMotion(false);
    applyVisibleBorders(false);
    applyExternalLinkPreference(true);
    try {
      window.localStorage.removeItem(preferenceKeys.reduceMotion);
      window.localStorage.removeItem(preferenceKeys.visibleBorders);
      window.localStorage.removeItem(preferenceKeys.residenceCountry);
      window.localStorage.setItem(preferenceKeys.externalLinks, 'true');
      if (residenceCountrySetting) residenceCountrySetting.value = '';
      toast('Preferencias de interfaz y región restablecidas.');
    } catch (storageError) {
      toast('Los ajustes se restablecieron en pantalla, pero no se pudieron guardar.');
    }
  });

  // Testimonial form preview: client-side only; no real approval, account, or backend is implied.
  $('#showReviewForm').addEventListener('click', function () {
    $('#reviewForm').classList.remove('hidden');
    $('#reviewName').focus();
  });
  $('#closeReviewForm').addEventListener('click', function () { $('#reviewForm').classList.add('hidden'); });
  $('#reviewForm').addEventListener('submit', function (event) {
    event.preventDefault();
    var name = $('#reviewName').value.trim();
    var message = $('#reviewText').value.trim();
    if (!name || !message) return;
    var card = document.createElement('article');
    card.className = 'review-card';
    var nameEl = document.createElement('b');
    nameEl.textContent = name;
    var meta = document.createElement('small');
    meta.textContent = 'VISTA PREVIA LOCAL · PENDIENTE DE AUTORIZACIÓN';
    var textEl = document.createElement('p');
    textEl.textContent = message;
    card.appendChild(nameEl);
    card.appendChild(document.createElement('br'));
    card.appendChild(meta);
    card.appendChild(textEl);
    $('#reviewList').prepend(card);
    $('#reviewEmpty').classList.add('hidden');
    $('#reviewCount').textContent = String($$('.review-card').length).padStart(2, '0');
    $('#reviewForm').reset();
    $('#reviewForm').classList.add('hidden');
    toast('Opinión añadida solo a esta vista previa. No se publicó ni modificó ningún nivel.');
  });
})();
