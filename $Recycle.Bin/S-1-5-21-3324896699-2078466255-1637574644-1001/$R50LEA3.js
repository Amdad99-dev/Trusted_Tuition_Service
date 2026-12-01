let currentUnit = "C";  // 'C' = Celsius, 'F' = Fahrenheit
let activeCityData = null;  // { name, country, lat, lon } of the shown city
let currentWeatherData = null;  // Raw payload returned by Open-Meteo
let favorites = JSON.parse(localStorage.getItem('skypluse_favs')||'[]');

// WMO WEATHER CODE LOOKUP TABLE
const wmoWeatherMap = {
    0: { desc: 'Clear sky', icon: 'sun', theme: 'clear', isDayIcon: 'sun', isNightIcon: 'moon' },
    1: { desc: 'Mainly clear', icon: 'cloud-sun', theme: 'clear', isDayIcon: 'cloud-sun', isNightIcon: 'cloud-moon' },
    2: { desc: 'Partly cloudy', icon: 'cloud-sun', theme: 'clouds', isDayIcon: 'cloud-sun', isNightIcon: 'cloud-moon' },
    3: { desc: 'Overcast', icon: 'cloud', theme: 'clouds', isDayIcon: 'cloud', isNightIcon: 'cloud' },
    45: { desc: 'Foggy', icon: 'cloud-fog', theme: 'clouds', isDayIcon: 'cloud-fog', isNightIcon: 'cloud-fog' },
    48: { desc: 'Rime fog', icon: 'cloud-fog', theme: 'clouds', isDayIcon: 'cloud-fog', isNightIcon: 'cloud-fog' },
    51: { desc: 'Light drizzle', icon: 'cloud-drizzle', theme: 'rain', isDayIcon: 'cloud-drizzle', isNightIcon: 'cloud-drizzle' },
    53: { desc: 'Moderate drizzle', icon: 'cloud-drizzle', theme: 'rain', isDayIcon: 'cloud-drizzle', isNightIcon: 'cloud-drizzle' },
    55: { desc: 'Dense drizzle', icon: 'cloud-rain', theme: 'rain', isDayIcon: 'cloud-rain', isNightIcon: 'cloud-rain' },
    61: { desc: 'Slight rain', icon: 'cloud-rain', theme: 'rain', isDayIcon: 'cloud-rain', isNightIcon: 'cloud-rain' },
    63: { desc: 'Moderate rain', icon: 'cloud-rain', theme: 'rain', isDayIcon: 'cloud-rain', isNightIcon: 'cloud-rain' },
    65: { desc: 'Heavy rain', icon: 'cloud-lightning', theme: 'rain', isDayIcon: 'cloud-lightning', isNightIcon: 'cloud-lightning' },
    71: { desc: 'Slight snow', icon: 'snowflake', theme: 'snow', isDayIcon: 'snowflake', isNightIcon: 'snowflake' },
    73: { desc: 'Moderate snow', icon: 'snowflake', theme: 'snow', isDayIcon: 'snowflake', isNightIcon: 'snowflake' },
    75: { desc: 'Heavy snow', icon: 'snowflake', theme: 'snow', isDayIcon: 'snowflake', isNightIcon: 'snowflake' },
    80: { desc: 'Rain showers', icon: 'cloud-rain', theme: 'rain', isDayIcon: 'cloud-rain', isNightIcon: 'cloud-rain' },
    81: { desc: 'Moderate showers', icon: 'cloud-rain', theme: 'rain', isDayIcon: 'cloud-rain', isNightIcon: 'cloud-rain' },
    82: { desc: 'Violent showers', icon: 'cloud-lightning', theme: 'rain', isDayIcon: 'cloud-lightning', isNightIcon: 'cloud-lightning' },
    95: { desc: 'Thunderstorm', icon: 'cloud-lightning', theme: 'thunderstorm', isDayIcon: 'cloud-lightning', isNightIcon: 'cloud-lightning' },
    96: { desc: 'Thunderstorm with hail', icon: 'cloud-hail', theme: 'thunderstorm', isDayIcon: 'cloud-hail', isNightIcon: 'cloud-hail' }
};

const DEFAULT_CITY = { lat: 21.4272, lon: 92.0058, name: "Cox's Bazar", country: "Bangladesh" };
const FALLBACK_WEATHER = { desc: 'Variable weather', icon: 'cloud', theme: 'clear', isDayIcon: 'sun', isNightIcon: 'moon' };

window.addEventListener('DOMContentLoaded', () => {
    lucide.createIcons();

    // Load initial weather (Cox's Bazar)
    fetchWeatherByCoords(DEFAULT_CITY.lat, DEFAULT_CITY.lon, DEFAULT_CITY.name, DEFAULT_CITY.country);

    // Initialize search listener
    handleSearchInput();

    // Hide search dropdown on outside click
    document.addEventListener('click', (e) => {
        if (!e.target.closest('#searchInput') && !e.target.closest('#searchResults')) {
            document.getElementById('searchResults').classList.add('hidden');
        }
    });

    // Geolocation button listener
    document.getElementById('geoBtn').addEventListener('click', getUserLocation);
});

// Helper for temporary notifications if not already defined
function showToast(message) {
    console.log("Toast:", message);
}

// Temperature formatter (converts C to F if unit is F)
function formatTemp(C) {
    if (currentUnit === 'F') {
        return Math.round((C * 9 / 5) + 32);
    }
    return Math.round(C);
}

// Set unit function called by unit toggle buttons
function setUnit(unit) {
    if (currentUnit === unit) return;
    currentUnit = unit;
    document.getElementById('unitC').classList.toggle('is-active', unit === 'C');
    document.getElementById('unitF').classList.toggle('is-active', unit === 'F');
    renderCurrentWeather();
    renderHourlyForecast();
    renderDayForecast();
}

async function fetchWeatherByCoords(lat, lon, cityName, countryName) {
    try {
        activeCityData = { name: cityName, country: countryName, lat: lat, lon: lon };
        const url =
            'https://api.open-meteo.com/v1/forecast' +
            `?latitude=${lat}&longitude=${lon}` +
            '&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,surface_pressure,wind_speed_10m,wind_direction_10m' +
            '&hourly=temperature_2m,weather_code,relative_humidity_2m' +
            '&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,uv_index_max' +
            '&forecast_days=10'+
            '&timezone=auto';

        const response = await fetch(url);
        if (!response.ok) throw new Error("Failed to retrieve weather data.");

        currentWeatherData = await response.json();
        renderCurrentWeather();
    } catch (error) {
        console.log(error);
        showToast("Error Loading Weather Data. Please try Again.");
    }
}


// show maps location in searchbar
function handleSearchInput() {
    const searchInputEl = document.getElementById("searchInput");
    if (!searchInputEl) return;

    searchInputEl.addEventListener("input", async (e) => {
        const query = e.target.value.trim();
        const resultContainer = document.getElementById("searchResults");

        if (query.length < 2) {
            resultContainer.classList.add("hidden");
            return;
        }

        try {
            const res = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query)}&count=5&language=en&format=json`);
            const data = await res.json();

            resultContainer.innerHTML = '';
            if (!data.results) {
                resultContainer.innerHTML = `<div style="padding: 10px;">No cities found</div>`;
                resultContainer.classList.remove("hidden");
                return;
            }


            const uniqueResults = data.results.filter((place, index, self) =>
                index === self.findIndex((t) => t.name.toLowerCase() === place.name.toLowerCase())
            );

            uniqueResults.forEach(place => {
                const item = document.createElement("div");
                item.style.padding = '10px';
                item.style.cursor = 'pointer';
                item.textContent = `${place.name}, ${place.country || ''}`;

                item.onclick = () => {
                    loadCity(place);
                };

                resultContainer.appendChild(item);
            });

            resultContainer.classList.remove('hidden');
        } catch (err) {
            console.error("Search error:", err);
        }
    });
}

function loadCity(place) {
    fetchWeatherByCoords(place.latitude, place.longitude, place.name, place.country);
    document.getElementById('searchInput').value = '';
    document.getElementById('searchResults').classList.add('hidden');
}

function loadCoxBazar() {
    fetchWeatherByCoords(DEFAULT_CITY.lat, DEFAULT_CITY.lon, DEFAULT_CITY.name, DEFAULT_CITY.country);
}



function getUserLocation() {
    if (!navigator.geolocation) {
        showToast('Geolocation is not supported by your browser.');
        return;
    }

    showToast('Detecting location...');

    navigator.geolocation.getCurrentPosition(
        async (position) => {
            const { latitude, longitude } = position.coords;
            try {
                const res = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${latitude.toFixed(2)},${longitude.toFixed(2)}&count=1`);
                const data = await res.json();

                let name = 'Current Location';
                let country = '';

                if (data.results && data.results.length > 0) {
                    name = data.results[0].name;
                    country = data.results[0].country || '';
                }

                fetchWeatherByCoords(latitude, longitude, name, country);
                showToast('Loaded weather for your location!');
            } catch (e) {
                fetchWeatherByCoords(latitude, longitude, 'My Location', '');
            }
        },
        () => showToast('Location access denied or unavailable.')
    );
}

function renderCurrentWeather() {
    if (!currentWeatherData || !activeCityData) {
        return;
    }

    const current = currentWeatherData.current;
    const daily = currentWeatherData.daily;
    const isDay = current.is_day === 1;

    // Set city name and current date
    document.getElementById("cityName").textContent = `${activeCityData.name}${activeCityData.country ? ", " + activeCityData.country : ""}`;

    const options = { weekday: 'long', month: 'short', day: 'numeric', year: 'numeric' };
    document.getElementById("currentDate").textContent = new Date().toLocaleDateString('en-US', options);

    // Set main temperatures and labels
    document.getElementById('currentTemp').textContent = formatTemp(current.temperature_2m);
    document.getElementById('tempDisplay').textContent = `°${currentUnit}`;
    document.getElementById('highTemp').textContent = formatTemp(daily.temperature_2m_max[0]);
    document.getElementById('lowTemp').textContent = formatTemp(daily.temperature_2m_min[0]);
    document.getElementById('feelsLike').textContent = formatTemp(current.apparent_temperature);

    // Weather description and icon mapping
    const codeInfo = wmoWeatherMap[current.weather_code] || FALLBACK_WEATHER;
    document.getElementById("weatherDesc").textContent = codeInfo.desc;

    const iconName = isDay ? codeInfo.isDayIcon : codeInfo.isNightIcon;
    document.getElementById('weatherIconContainer').innerHTML = `
        <i data-lucide="${iconName}" class="icon-weather"></i>
        <p id="weatherDesc" class="weather-desc">${codeInfo.desc}</p>
    `;
    UpdateTheme(codeInfo.theme, isDay);

    document.getElementById("weatherBadge").textContent = isDay ? "Daytime" : "Nighttime";


    // Metric season 

     const humidityVal = current.relative_humidity_2m;
    safeSetText("metricHumidity", `${humidityVal}%`); // under safesetText first declear id name the call any value;
    safeSetText("humidityStatus", humidityVal > 70 ? 'High Humidity' : humidityVal < 30 ? 'Dry Air' : 'Comfortable');
    

         safeSetText("metricWind", `${Math.round(current.wind_speed_10m)} km/h`);
         safeSetText("windStatus", `Direction: ${getWindDirection(current.wind_direction_10m)}`);
        
     const maxUV = daily.uv_index_max[0] || 0;
    safeSetText("metricUV", maxUV.toFixed(1));
    safeSetText("uvStatus", getUVDescription(maxUV));

     safeSetText("metricPressure", `${Math.round(current.surface_pressure)} hPa`);
        safeSetText("pressureStatus", current.surface_pressure > 1013 ? 'High Pressure' : 'Low Pressure');
    
            safeSetText("metricVisibility", '10+ km');
        safeSetText("visibilityStatus", 'Clear visibility');


        safeSetText("sunriseTime", formatTimeStr(daily.sunrise[0]));
        safeSetText("sunsetTime", formatTimeStr(daily.sunset[0]));
    // Refresh Lucide icons for dynamically added elements
    lucide.createIcons();
      
    renderHourlyForecast();
    renderDayForecast();
    updateFavoriteButton();
    renderFavoritesChips();

}


    // --- HELPER FUNCTIONS for every every matric season must need

    function safeSetText(id ,text){
       const el=document.getElementById(id);
       if(el)el.textContent=text;
    }



// Helper for wind direction degrees to text
function getWindDirection(degrees) {
    if(degrees===undefined|| degrees===null)return 'N/A'
const directions = [
        'North', 'North-Northeast', 'Northeast', 'East-Northeast', 
        'East', 'East-Southeast', 'Southeast', 'South-Southeast', 
        'South', 'South-Southwest', 'Southwest', 'West-Southwest', 
        'West', 'West-Northwest', 'Northwest', 'North-Northwest'
    ];

    const index=Math.round((degrees%360)/22.5);
    return directions[index%16];
}

// Helper for UV index description
function getUVDescription(uv){
if(uv <= 2) return 'Low UV (Safe)';
if(uv <= 5) return 'Moderate UV (Wear Sunscreen)';
if(uv <= 7) return 'High UV (Seek Shade)';
if(uv <= 10) return 'Very High UV (Protect Skin)';
return 'Extreme Caution';
}

// Helper for formatting sunrise/sunset ISO strings into readable time
function formatTimeStr(check){
    if(!check) return '---';
    const date=new Date(check);
    return date.toLocaleTimeString("en-US",{hour:'numeric',minute:"2-digit",hour12:true});
}
    
// update for background color

function UpdateTheme(ThemeCatagory, isDay) {
    let themeClass;
    switch (ThemeCatagory) {
        case 'clear':
            themeClass = isDay ? 'theme-clear-day' : 'theme-clear-night';
            break;

        case "clouds":
            themeClass = isDay ? 'theme-clouds-day' : 'theme-clouds-night';


        case "rain":
            themeClass = 'theme-rain';

        case "snow":
            themeClass = 'theme-snow'

        case "thunderstrom":
            themeClass = 'theme-thunderstrom';

        default:
            themeClass = 'theme-default';
            break;
    }

    const body = document.body;
    body.className = '';
    body.classList.add(themeClass);
}
// show will be 24 hours weathen result
function renderHourlyForecast() {
    const container = document.getElementById("hourlyforecastContainer");
    container.innerHTML = '';

    if (!currentWeatherData || !currentWeatherData.hourly) return;

    const hourly = currentWeatherData.hourly;
    const currentHour = new Date().getHours();

    for (let i = currentHour; i < currentHour + 24; i++) {
        if (!hourly.time[i]) break;

        const hourDate = new Date(hourly.time[i]);
        // FIXED: Changed 'hours' to singular 'hour'
        const displayTime = hourDate.toLocaleTimeString("en-US", { hour: "numeric", hour12: true });

        const temp = formatTemp(hourly.temperature_2m[i]);

        // FIXED: Properly look up WMO weather map object
        const codeInfo = wmoWeatherMap[hourly.weather_code[i]] || FALLBACK_WEATHER;

        const isDaytime = hourDate.getHours() >= 6 && hourDate.getHours() <= 19;
        const iconName = isDaytime ? (codeInfo.isDayIcon || 'sun') : (codeInfo.isNightIcon || 'moon');

        // FIXED: Changed createComment to createElement
        const card = document.createElement("div");
        card.className = "hour-card";

        // FIXED: Changed data-include to data-lucide
        card.innerHTML = `
            <span class="hour-time">${i === currentHour ? "Now" : displayTime}</span>
            <i data-lucide="${iconName}" class="icon-xl"></i>
            <span class="hour-temp">${temp}°</span>
        `;

        container.append(card);
    }

    lucide.createIcons();
}

function renderDayForecast() {
    const dayContainer = document.getElementById("dailyforecastContainer");
    if (!dayContainer) return;
    dayContainer.innerHTML = "";
    
    if (!currentWeatherData || !currentWeatherData.daily) return;

    const daily = currentWeatherData.daily;
    
    // This loop will automatically loop through all 10 days returned by the API
    daily.time.forEach((dateStr, index) => {
        const date = new Date(dateStr + 'T00:00:00');
        const dayName = index === 0 ? 'Today' : date.toLocaleDateString('en-US', { weekday: 'short' });
        const dateFormat = date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        
        const maxTemp = formatTemp(daily.temperature_2m_max[index]);
        const minTemp = formatTemp(daily.temperature_2m_min[index]);
        const codeInfo = wmoWeatherMap[daily.weather_code[index]] || { desc: 'variable', isDayIcon: 'sun' };

        const row = document.createElement("div");
        row.className = "day-row";

        row.innerHTML = `
            <div class="day-info">
                <p class="day-name">${dayName}</p>
                <p class="day-date txt-slate-300">${dateFormat}</p>
            </div>
            <div class="day-condition">
                <span><i data-lucide="${codeInfo.isDayIcon || 'sun'}" class=" txt-amber-300"></i></span>
                <span class="day-desc txt-slate-200">${codeInfo.desc}</span>
            </div>
            <div class="day-temps">
                <span class="day-max">${maxTemp}°</span>
                <span class="day-min">${minTemp}°</span>
            </div>
        `;
        dayContainer.appendChild(row);
    });

    lucide.createIcons();
}

  //FAVORITES & UNITS

function toggleFavorite() {
    if (!activeCityData) return;
    const index = favorites.findIndex((a) => a.name.toLowerCase() === activeCityData.name.toLowerCase());
 
    if (index > -1) {
        favorites.splice(index, 1);
        showToast(`Removed ${activeCityData.name} from Favorites.`);
    } else {
        favorites.push({ ...activeCityData });
        showToast(`Added ${activeCityData.name} to Favorites`);   
    }

    localStorage.setItem('skypulse_favs', JSON.stringify(favorites));
    
    updateFavoriteButton();
    renderFavoritesChips();
}

function updateFavoriteButton() {
    if (!activeCityData) return;
    const isFav = favorites.some((a) => a.name.toLowerCase() === activeCityData.name.toLowerCase());
    const favIcon = document.getElementById("favIcon");
    
    if (favIcon) {
        favIcon.setAttribute('fill', isFav ? '#f59e0b' : 'none');
    }
    
    const favBtn = document.getElementById("favBtn");
    if (favBtn) {
        favBtn.classList.toggle('is-fav', isFav);
    }
}

function renderFavoritesChips() {
    const Container = document.getElementById("favoritesContainer");
    if (!Container) return;
    
    Container.innerHTML = "";
    
    if (favorites.length === 0) {
        Container.innerHTML = `<span class="favorites-empty" style="font-size: 12px; color: rgba(203,213,225,0.6);">No saved cities. Search and click the star to save locations!</span>`;
        return;
    }
    
    favorites.forEach((fav) => {
        const chip = document.createElement("button");
        chip.className = 'fav-chip glass-card-subtle';
        
        // 👉 এখানে data-city="${fav.name}" যুক্ত করা হয়েছে
        chip.innerHTML = `
           <i data-lucide="map-pin" class="icon-xs txt-cyan-300"></i>
           <span>${fav.name}</span>
           <i data-lucide="x" class="icon-xs remove-fav" style="cursor: pointer; opacity: 0.7; transition: 0.2s;" data-city="${fav.name}"></i>
        `;

        // 👉 এখানে (e) প্যারামিটারটি যুক্ত করা হয়েছে
        chip.onclick = (e) => {
            if (e.target.closest(".remove-fav")) return;
            fetchWeatherByCoords(fav.lat, fav.lon, fav.name, fav.country);
        };
        
        Container.appendChild(chip);
    });
    
    lucide.createIcons();

    // রিমুভ বাটনে ক্লিক ইভেন্ট হ্যান্ডলার যুক্ত করা
    Container.querySelectorAll(".remove-fav").forEach((removeBtn) => {
        removeBtn.onclick = (e) => {
            e.stopPropagation();
            const cityName = removeBtn.getAttribute("data-city");
            
            if (!cityName) return;

            favorites = favorites.filter(a => a.name.toLowerCase() !== cityName.toLowerCase());
            localStorage.setItem('skypulse_favs', JSON.stringify(favorites));

            renderFavoritesChips();
            updateFavoriteButton();
            showToast(`Removed ${cityName} from Favorites.`);
            if(typeof loadCoxBazar==="function"){
                loadCoxBazar();
            }
        };
    });
};

function showToast(message) {
    const toast = document.getElementById('toast');
    const toastMsg = document.getElementById('toastMsg');

    toastMsg.textContent = message;

    // .toast-visible is defined in css/style.css (fade + slide in)
    toast.classList.add('toast-visible');
    setTimeout(() => toast.classList.remove('toast-visible'), 3000);
}
