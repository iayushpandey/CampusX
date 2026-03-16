document.addEventListener('DOMContentLoaded', () => {
    // Check Auth Status everywhere except login/register pages
    checkAuth();
});

async function checkAuth() {
    try {
        const res = await fetch('/api/currentUser');
        const data = await res.json();
        if (data.user) {
            // Logged in
            const userNameElements = document.querySelectorAll('.user-name-display');
            userNameElements.forEach(el => el.textContent = `Hi, ${data.user.name}`);
        }
    } catch (e) {
        console.error('Auth verification failed', e);
    }
}

async function handleLogout() {
    try {
        await fetch('/api/logout', { method: 'POST' });
        window.location.href = '/login';
    } catch (e) {
        console.error('Logout failed', e);
    }
}

async function generateDescription() {
    const name = document.getElementById('name').value;
    const condition = document.getElementById('condition').value;
    const descField = document.getElementById('description');
    const btn = document.getElementById('btn-gen-desc');
    
    if (!name) {
        alert("Please enter an item name first.");
        return;
    }

    btn.textContent = "Generating...";
    btn.disabled = true;

    try {
        const res = await fetch('/generate-description', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name, condition })
        });
        const data = await res.json();
        
        if (data.description) {
            descField.value = data.description;
        } else if (data.error) {
            alert(data.error);
        }
    } catch (e) {
        alert("Error generating description.");
        console.error(e);
    } finally {
        btn.innerHTML = `✨ Generate Description`;
        btn.disabled = false;
    }
}

async function suggestPrice() {
    const name = document.getElementById('name').value;
    const condition = document.getElementById('condition').value;
    const priceDisplay = document.getElementById('ai-price-suggestion');
    const btn = document.getElementById('btn-sugg-price');
    
    if (!name) {
        alert("Please enter an item name first.");
        return;
    }

    btn.textContent = "Suggesting...";
    btn.disabled = true;
    priceDisplay.textContent = "";

    try {
        const res = await fetch('/suggest-price', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name, condition })
        });
        const data = await res.json();
        
        if (data.priceSuggestion) {
            priceDisplay.textContent = `Gemini Suggests: ${data.priceSuggestion}`;
        } else if (data.error) {
            alert(data.error);
        }
    } catch (e) {
        alert("Error suggesting price.");
        console.error(e);
    } finally {
        btn.innerHTML = `💡 AI Price Suggestion`;
        btn.disabled = false;
    }
}
