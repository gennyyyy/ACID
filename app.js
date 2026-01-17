// API Base URL
const API_URL = 'http://localhost:3000/api';

// ===== DOM Elements =====
const accountsGrid = document.getElementById('accounts-grid');
const stepsLog = document.getElementById('steps-log');

// Debug logging
console.log('DOM Elements loaded:', { accountsGrid, stepsLog });

// ===== Initialize =====
document.addEventListener('DOMContentLoaded', () => {
    loadAccounts();
    refreshDurability();
    initCarousel();
});

// ===== Account Functions =====
async function loadAccounts() {
    try {
        const response = await fetch(`${API_URL}/accounts`);
        const accounts = await response.json();

        // Update account cards
        accountsGrid.innerHTML = accounts.map(account => `
      <div class="account-card">
        <div class="name">${account.account_name}</div>
        <div class="balance">$${parseFloat(account.balance).toFixed(2)}</div>
        <div class="id">ID: ${account.id}</div>
      </div>
    `).join('');

        // Update all dropdown selects with actual account data
        const dropdownIds = [
            'atomic-from', 'atomic-to',
            'consistency-account',
            'isolation-account'
        ];

        dropdownIds.forEach(id => {
            const select = document.getElementById(id);
            if (select) {
                const currentValue = select.value;
                select.innerHTML = accounts.map(account =>
                    `<option value="${account.id}">${account.account_name} (ID: ${account.id})</option>`
                ).join('');
                // Try to restore previous selection
                if (currentValue && accounts.some(a => a.id == currentValue)) {
                    select.value = currentValue;
                }
            }
        });

    } catch (error) {
        accountsGrid.innerHTML = `<p style="color: var(--accent-red);">Error loading accounts: ${error.message}</p>`;
    }
}

async function resetAccounts() {
    try {
        const response = await fetch(`${API_URL}/reset`, { method: 'POST' });
        const data = await response.json();
        showResult('atomicity-result', { success: true, message: 'Accounts reset to initial state!' });
        loadAccounts();
        refreshDurability();
    } catch (error) {
        showResult('atomicity-result', { success: false, message: error.message });
    }
}

// ===== ATOMICITY Demo =====
async function atomicTransfer() {
    const fromId = document.getElementById('atomic-from').value;
    const toId = document.getElementById('atomic-to').value;
    const amount = parseFloat(document.getElementById('atomic-amount').value);

    if (fromId === toId) {
        showResult('atomicity-result', { success: false, message: 'Cannot transfer to the same account!' });
        return;
    }

    try {
        const response = await fetch(`${API_URL}/transfer/atomic`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ fromId, toId, amount })
        });

        const data = await response.json();
        showResult('atomicity-result', data);
        displaySteps(data.steps, data.explanation);
        loadAccounts();
        refreshDurability();
    } catch (error) {
        showResult('atomicity-result', { success: false, message: error.message });
    }
}

async function nonAtomicTransfer() {
    const fromId = document.getElementById('atomic-from').value;
    const toId = document.getElementById('atomic-to').value;
    const amount = parseFloat(document.getElementById('atomic-amount').value);

    if (fromId === toId) {
        showResult('atomicity-result', { success: false, message: 'Cannot transfer to the same account!' });
        return;
    }

    try {
        const response = await fetch(`${API_URL}/transfer/non-atomic`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ fromId, toId, amount, failAfterDebit: true })
        });

        const data = await response.json();
        showResult('atomicity-result', data, 'warning');
        displaySteps(data.steps, data.explanation || data.warning);
        loadAccounts();
    } catch (error) {
        showResult('atomicity-result', { success: false, message: error.message });
    }
}

// ===== CONSISTENCY Demo =====
async function testConsistency() {
    const accountId = document.getElementById('consistency-account').value;
    const amount = parseFloat(document.getElementById('consistency-amount').value);

    try {
        const response = await fetch(`${API_URL}/transfer/consistency`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ fromId: accountId, amount })
        });

        const data = await response.json();
        showResult('consistency-result', data);

        if (!data.success) {
            displaySteps([
                { step: 1, action: `Check balance constraint: balance >= 0`, status: 'checking' },
                { step: 2, action: `Current balance: $${data.currentBalance}`, status: 'info' },
                { step: 3, action: `Attempted withdrawal: $${data.attemptedWithdrawal}`, status: 'info' },
                { step: 4, action: `Would result in: $${data.wouldResultIn}`, status: 'failed' },
                { step: 5, action: `CONSTRAINT VIOLATION PREVENTED!`, status: 'failed' }
            ], data.explanation);
        } else {
            displaySteps([
                { step: 1, action: `Checked balance constraint`, status: 'success' },
                { step: 2, action: `Previous balance: $${data.previousBalance}`, status: 'success' },
                { step: 3, action: `Withdrawal of $${amount} approved`, status: 'success' },
                { step: 4, action: `New balance: $${data.newBalance}`, status: 'success' }
            ], data.explanation);
        }

        loadAccounts();
    } catch (error) {
        showResult('consistency-result', { success: false, message: error.message });
    }
}

// ===== ISOLATION Demo =====
async function testIsolation() {
    const accountId = document.getElementById('isolation-account').value;
    const resultBox = document.getElementById('isolation-result');

    resultBox.innerHTML = '<div class="loading"></div> Running concurrent transactions...';
    resultBox.className = 'result-box';

    // Get initial balance
    const accountsResponse = await fetch(`${API_URL}/accounts`);
    const accounts = await accountsResponse.json();
    const initialBalance = parseFloat(accounts.find(a => a.id == accountId).balance);

    // Run two concurrent transactions
    const transaction1 = fetch(`${API_URL}/transfer/concurrent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accountId, amount: 50, delay: 2000 })
    }).then(r => r.json());

    const transaction2 = fetch(`${API_URL}/transfer/concurrent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accountId, amount: 50, delay: 2000 })
    }).then(r => r.json());

    try {
        const [result1, result2] = await Promise.all([transaction1, transaction2]);

        // Get final balance
        const finalAccountsResponse = await fetch(`${API_URL}/accounts`);
        const finalAccounts = await finalAccountsResponse.json();
        const finalBalance = parseFloat(finalAccounts.find(a => a.id == accountId).balance);

        const expectedBalance = initialBalance + 100;
        const isCorrect = finalBalance === expectedBalance;

        showResult('isolation-result', {
            success: isCorrect,
            message: isCorrect
                ? `✅ ISOLATION WORKING! Both transactions completed correctly.`
                : `⚠️ Race condition detected!`
        });

        displaySteps([
            { step: 1, action: `Transaction ${result1.transactionId} started`, status: 'success' },
            { step: 2, action: `Transaction ${result2.transactionId} started (concurrent)`, status: 'success' },
            { step: 3, action: `Row locked by first transaction - second waits`, status: 'info' },
            { step: 4, action: `Transaction ${result1.transactionId}: Added $50`, status: 'success' },
            { step: 5, action: `Transaction ${result2.transactionId}: Added $50`, status: 'success' },
            { step: 6, action: `Initial: $${initialBalance} | Final: $${finalBalance} | Expected: $${expectedBalance}`, status: isCorrect ? 'success' : 'failed' }
        ], 'Due to row-level locking (FOR UPDATE), concurrent transactions wait for each other. This prevents race conditions and ensures data integrity.');

        loadAccounts();
    } catch (error) {
        showResult('isolation-result', { success: false, message: error.message });
    }
}

// ===== DURABILITY Demo =====
async function refreshDurability() {
    // Load server info
    try {
        const serverResponse = await fetch(`${API_URL}/server-info`);
        const serverInfo = await serverResponse.json();

        document.getElementById('server-info').innerHTML = `
      <strong>🖥️ Server Status:</strong><br>
      Started: ${new Date(serverInfo.startTime).toLocaleString()}<br>
      Uptime: ${serverInfo.uptime}<br>
      <em>${serverInfo.message}</em>
    `;
    } catch (error) {
        document.getElementById('server-info').innerHTML = `
      <strong>❌ Server Offline</strong><br>
      The data is still safe in MySQL!
    `;
    }

    // Load transaction log
    try {
        const logResponse = await fetch(`${API_URL}/transactions`);
        const transactions = await logResponse.json();

        if (transactions.length === 0) {
            document.getElementById('log-entries').innerHTML = '<em>No transactions yet. Make a transfer to see logs.</em>';
        } else {
            document.getElementById('log-entries').innerHTML = transactions.map(t => `
        <div class="log-entry">
          <strong>${t.from_name || 'N/A'}</strong> → <strong>${t.to_name || 'N/A'}</strong>: 
          $${parseFloat(t.amount).toFixed(2)} 
          <span style="color: ${t.status === 'completed' ? 'var(--accent-green)' : 'var(--accent-red)'}">
            [${t.status}]
          </span>
          <br><small>${new Date(t.created_at).toLocaleString()}</small>
        </div>
      `).join('');
        }
    } catch (error) {
        document.getElementById('log-entries').innerHTML = `<em>Error loading logs: ${error.message}</em>`;
    }
}

// ===== Helper Functions =====
function showResult(elementId, data, forceType = null) {
    const resultBox = document.getElementById(elementId);
    const type = forceType || (data.success ? 'success' : 'error');

    resultBox.className = `result-box ${type}`;
    resultBox.innerHTML = `
    <strong>${data.success ? '✅ Success' : '❌ Failed'}</strong><br>
    ${data.message}
    ${data.explanation ? `<br><br><em>${data.explanation}</em>` : ''}
    ${data.warning ? `<br><br><strong style="color: var(--accent-yellow);">⚠️ ${data.warning}</strong>` : ''}
  `;
}

function displaySteps(steps, summary = '') {
    if (!stepsLog) {
        console.error('Steps log element not found!');
        return;
    }

    console.log('Displaying steps:', steps);

    if (!steps || steps.length === 0) {
        stepsLog.innerHTML = '<p class="placeholder">No steps to display.</p>';
        return;
    }

    let html = steps.map(step => `
    <div class="step-item ${step.status}">
      <div class="step-number">${step.step}</div>
      <div class="step-content">
        <div class="step-action">${step.action}</div>
        ${step.error ? `<div class="step-status" style="color: var(--accent-red);">${step.error}</div>` : ''}
      </div>
    </div>
  `).join('');

    if (summary) {
        html += `<div style="margin-top: 1rem; padding-top: 1rem; border-top: 1px solid var(--border-color); color: var(--text-secondary); font-style: italic;">${summary}</div>`;
    }

    stepsLog.innerHTML = html;
    console.log('Steps displayed successfully');
}

// ===== Carousel Logic =====
let carouselState = { index: 0, slides: [], track: null, prevBtn: null, nextBtn: null, dots: null, timer: null };

function initCarousel() {
    const track = document.querySelector('.carousel-track');
    if (!track) {
        console.error('Carousel track element not found!');
        return;
    }
    
    const slides = Array.from(track.querySelectorAll('.acid-card'));
    console.log('Carousel initialized with slides:', slides.length);
    
    carouselState.track = track;
    carouselState.slides = slides;
    carouselState.index = 0;

    // controls
    carouselState.prevBtn = document.getElementById('carousel-prev');
    carouselState.nextBtn = document.getElementById('carousel-next');
    carouselState.dots = document.getElementById('carousel-dots');

    console.log('Carousel controls:', { prevBtn: carouselState.prevBtn, nextBtn: carouselState.nextBtn, dots: carouselState.dots });

    if (carouselState.prevBtn) carouselState.prevBtn.addEventListener('click', prevCarousel);
    if (carouselState.nextBtn) carouselState.nextBtn.addEventListener('click', nextCarousel);

    // build dots
    renderDots();
    updateCarousel();

    // keyboard navigation
    document.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowLeft') prevCarousel();
        if (e.key === 'ArrowRight') nextCarousel();
    });

    // autoplay
    startAutoplay();
    // pause on hover
    track.addEventListener('mouseenter', stopAutoplay);
    track.addEventListener('mouseleave', startAutoplay);
    window.addEventListener('resize', updateCarousel);
}

function renderDots() {
    if (!carouselState.dots) return;
    carouselState.dots.innerHTML = '';
    carouselState.slides.forEach((s, i) => {
        const btn = document.createElement('button');
        btn.className = i === carouselState.index ? 'active' : '';
        btn.setAttribute('aria-label', `Slide ${i+1}`);
        btn.addEventListener('click', () => { goToSlide(i); });
        carouselState.dots.appendChild(btn);
    });
}

function updateCarousel() {
    const { track, slides, index } = carouselState;
    if (!track || slides.length === 0) return;
    const wrapper = track.parentElement;
    const slideWidth = wrapper ? wrapper.getBoundingClientRect().width : slides[0].getBoundingClientRect().width;
    const offset = index * slideWidth;
    track.style.transform = `translateX(-${offset}px)`;
    // update dots
    if (carouselState.dots) {
        Array.from(carouselState.dots.children).forEach((b, i) => b.classList.toggle('active', i === index));
    }
}

function goToSlide(i) {
    const len = carouselState.slides.length;
    if (i < 0) i = 0;
    if (i >= len) i = len -1;
    carouselState.index = i;
    updateCarousel();
}

function nextCarousel() { goToSlide(carouselState.index + 1); }
function prevCarousel() { goToSlide(carouselState.index - 1); }

function startAutoplay() {
    stopAutoplay();
    carouselState.timer = setInterval(() => {
        const next = (carouselState.index + 1) % (carouselState.slides.length || 1);
        goToSlide(next);
    }, 5000);
}

function stopAutoplay() {
    if (carouselState.timer) {
        clearInterval(carouselState.timer);
        carouselState.timer = null;
    }
}
