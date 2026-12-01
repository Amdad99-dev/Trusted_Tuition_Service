/* =====================================================================
   SkyPulse Weather Dashboard - Application Logic
   Data source : Open-Meteo (free, no API key required)
   ================================================================----- */

   let currentUnit = 'C';             // 'C' = Celsius, 'F' = Fahrenheit
   let activeCityData = null;         // { name, country, lat, lon } of the shown city
   let currentWeatherData = null;     // Raw payload returned by Open-Meteo
   let favorites = JSON.parse(localStorage.getItem('skypulse_favs') || '[]');
   let searchDebounceTimeout = null;
   let lastSearchResults = [];        // Cached geocoding matches
   
   // Default city: Cox's Bazar, Bangladesh
   const DEFAULT_CITY = { lat: 21.4272, lon: 92.0058, name: "Cox's Bazar", country: 'Bangladesh' };
   
   /* ---------------------------------------------------------------------
      WMO WEATHER CODE LOOKUP TABLE
      --------------------------------------------------------------------- */
   const wmoWeatherMap = {
       0:  { desc: 'Clear sky',             icon: 'sun',               theme: 'clear',        isDayIcon: 'sun',               isNightIcon: 'moon' },
       1:  { desc: 'Mainly clear',          icon: 'cloud-sun',         theme: 'clear',        isDayIcon: 'cloud-sun',         isNightIcon: 'cloud-moon' },
       2:  { desc: 'Partly cloudy',         icon: 'cloud-sun',         theme: 'clouds',       isDayIcon: 'cloud-sun',         isNightIcon: 'cloud-moon' },
       3:  { desc: 'Overcast',              icon: 'cloud',             theme: 'clouds',       isDayIcon: 'cloud',             isNightIcon: 'cloud' },
       45: { desc: 'Foggy',                 icon: 'cloud-fog',         theme: 'clouds',       isDayIcon: 'cloud-fog',         isNightIcon: 'cloud-fog' },
       48: { desc: 'Rime fog',              icon: 'cloud-fog',         theme: 'clouds',       isDayIcon: 'cloud-fog',         isNightIcon: 'cloud-fog' },
       51: { desc: 'Light drizzle',         icon: 'cloud-drizzle',     theme: 'rain',         isDayIcon: 'cloud-drizzle',     isNightIcon: 'cloud-drizzle' },
       53: { desc: 'Moderate drizzle',      icon: 'cloud-drizzle',     theme: 'rain',         isDayIcon: 'cloud-drizzle',     isNightIcon: 'cloud-drizzle' },
       55: { desc: 'Dense drizzle',         icon: 'cloud-rain',        theme: 'rain',         isDayIcon: 'cloud-rain',        isNightIcon: 'cloud-rain' },
       61: { desc: 'Slight rain',           icon: 'cloud-rain',        theme: 'rain',         isDayIcon: 'cloud-rain',        isNightIcon: 'cloud-rain' },
       63: { desc: 'Moderate rain',         icon: 'cloud-rain',        theme: 'rain',         isDayIcon: 'cloud-rain',        isNightIcon: 'cloud-rain' },
       65: { desc: 'Heavy rain',            icon: 'cloud-lightning',   theme: 'rain',         isDayIcon: 'cloud-lightning',   isNightIcon: 'cloud-lightning' },
       71: { desc: 'Slight snow',           icon: 'snowflake',         theme: 'snow',         isDayIcon: 'snowflake',         isNightIcon: 'snowflake' },
       73: { desc: 'Moderate snow',         icon: 'snowflake',         theme: 'snow',         isDayIcon: 'snowflake',         isNightIcon: 'snowflake' },
       75: { desc: 'Heavy snow',            icon: 'snowflake',         theme: 'snow',         isDayIcon: 'snowflake',         isNightIcon: 'snowflake' },
       80: { desc: 'Rain showers',          icon: 'cloud-rain',        theme: 'rain',         isDayIcon: 'cloud-rain',        isNightIcon: 'cloud-rain' },
       81: { desc: 'Moderate showers',      icon: 'cloud-rain',        theme: 'rain',         isDayIcon: 'cloud-rain',        isNightIcon: 'cloud-rain' },
       82: { desc: 'Violent showers',       icon: 'cloud-lightning',   theme: 'rain',         isDayIcon: 'cloud-lightning',   isNightIcon: 'cloud-lightning' },
       95: { desc: 'Thunderstorm',          icon: 'cloud-lightning',   theme: 'thunderstorm', isDayIcon: 'cloud-lightning',   isNightIcon: 'cloud-lightning' },
       96: { desc: 'Thunderstorm with hail', icon: 'cloud-hail',       theme: 'thunderstorm', isDayIcon: 'cloud-hail',        isNightIcon: 'cloud-hail' }
   };
   
   const FALLBACK_WEATHER = { desc: 'Variable weather', icon: 'cloud', theme: 'clear', isDayIcon: 'sun', isNightIcon: 'moon' };
   
   const THEME_CLASSES = [
       'theme-default',
       'theme-clear-day',
       'theme-clear-night',
       'theme-clouds-day',
       'theme-clouds-night',
       'theme-rain',
       'theme-snow',
       'theme-thunderstorm'
   ];
   
   /* ---------------------------------------------------------------------
      INITIALIZATION & EVENT WIRING
      --------------------------------------------------------------------- */
   window.addEventListener('DOMContentLoaded', () => {
       lucide.createIcons();
       renderFavoritesChips();
   
       // Load initial weather (Cox's Bazar)
       fetchWeatherByCoords(DEFAULT_CITY.lat, DEFAULT_CITY.lon, DEFAULT_CITY.name, DEFAULT_CITY.country);
   
       // Search input autocomplete listener
       document.getElementById('searchInput').addEventListener('input', handleSearchInput);
   
       // Form submit listener
       document.getElementById('searchForm').addEventListener('submit', handleSearchSubmit);
   
       // Hide search dropdown on outside click
       document.addEventListener('click', (e) => {
           if (!e.target.closest('#searchInput') && !e.target.closest('#searchResults')) {
               document.getElementById('searchResults').classList.add('hidden');
           }
       });
   
       // Geolocation button listener
       document.getElementById('geoBtn').addEventListener('click', getUserLocation);
   });
   
   /* ---------------------------------------------------------------------
      API CALLS (Open-Meteo & Geocoding)
      --------------------------------------------------------------------- */
   async function fetchWeatherByCoords(lat, lon, cityName, countryName) {
       try {
           activeCityData = { name: cityName, country: countryName, lat: lat, lon: lon };
           updateFavoriteButtonState();
   
           const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,surface_pressure,wind_speed_10m,wind_direction_10m&hourly=temperature_2m,weather_code,relative_humidity_2m&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,uv_index_max&timezone=auto`;
   
           const response = await fetch(url);
           if (!response.ok) throw new Error('Failed to retrieve weather data.');
   
           currentWeatherData = await response.json();
   
           renderCurrentWeather();
           renderHourlyForecast();
           renderDailyForecast();
       } catch (err) {
           console.error(err);
           showToast('Error loading weather data. Please try again.');
       }
   }
   
   function handleSearchInput(e) {
       const query = e.target.value.trim();
       clearTimeout(searchDebounceTimeout);
   
       if (query.length < 2) {
           document.getElementById('searchResults').classList.add('hidden');
           lastSearchResults = [];
           return;
       }
   
       searchDebounceTimeout = setTimeout(() => lookupCities(query), 300);
   }
   
   async function lookupCities(query) {
       try {
           const res = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query)}&count=5&language=en&format=json`);
           const data = await res.json();
   
           const resultsContainer = document.getElementById('searchResults');
           resultsContainer.innerHTML = '';
           lastSearchResults = data.results || [];
   
           if (lastSearchResults.length === 0) {
               resultsContainer.innerHTML = `<div class="search-empty txt-slate-300" style="padding: 1rem; text-align: center;">No cities found</div>`;
               resultsContainer.classList.remove('hidden');
               return;
           }
   
           lastSearchResults.forEach((place) => {
               const item = document.createElement('div');
               item.className = 'search-item';
               item.style.padding = '10px 15px';
               item.style.cursor = 'pointer';
               item.style.display = 'flex';
               item.style.justifyContent = 'space-between';
               item.innerHTML = `
                   <div class="search-item-main" style="display: flex; align-items: center; gap: 8px;">
                       <i data-lucide="map-pin" class="icon-md txt-cyan-300"></i>
                       <span class="search-item-name" style="font-weight: 500;">${place.name}</span>
                       <span class="search-item-meta txt-slate-300" style="font-size: 12px;">${place.admin1 ? place.admin1 + ',' : ''} ${place.country || ''}</span>
                   </div>
               `;
               item.onclick = () => loadCity(place);
               resultsContainer.appendChild(item);
           });
   
           lucide.createIcons();
           resultsContainer.classList.remove('hidden');
       } catch (err) {
           console.error(err);
       }
   }
   
   function handleSearchSubmit(e) {
       e.preventDefault();
       const typed = document.getElementById('searchInput').value.trim();
       if (typed.length < 2) return;
   
       if (lastSearchResults.length > 0) {
           loadCity(lastSearchResults[0]);
       } else {
           lookupCities(typed).then(() => {
               if (lastSearchResults.length === 0) {
                   showToast(`No city named "${typed}" was found.`);
                   return;
               }
               loadCity(lastSearchResults[0]);
           });
       }
   }
   
   function loadCity(place) {
       fetchWeatherByCoords(place.latitude, place.longitude, place.name, place.country);
       document.getElementById('searchInput').value = '';
       document.getElementById('searchResults').classList.add('hidden');
       lastSearchResults = [];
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
   
   /* ---------------------------------------------------------------------
      RENDERING LOGIC
      --------------------------------------------------------------------- */
   function renderCurrentWeather() {
       if (!currentWeatherData || !activeCityData) return;
   
       const current = currentWeatherData.current;
       const daily = currentWeatherData.daily;
       const isDay = current.is_day === 1;
   
       document.getElementById('cityName').textContent = `${activeCityData.name}${activeCityData.country ? ', ' + activeCityData.country : ''}`;
   
       const options = { weekday: 'long', month: 'short', day: 'numeric', year: 'numeric' };
       document.getElementById('currentDate').textContent = new Date().toLocaleDateString('en-US', options);
   
       document.getElementById('mainTemp').textContent = formatTemp(current.temperature_2m);
       document.getElementById('unitDisplay').textContent = `°${currentUnit}`;
       document.getElementById('highTemp').textContent = `${formatTemp(daily.temperature_2m_max[0])}°${currentUnit}`;
       document.getElementById('lowTemp').textContent = `${formatTemp(daily.temperature_2m_min[0])}°${currentUnit}`;
       document.getElementById('feelsLike').textContent = `${formatTemp(current.apparent_temperature)}°${currentUnit}`;
   
       const codeInfo = wmoWeatherMap[current.weather_code] || FALLBACK_WEATHER;
       document.getElementById('weatherDesc').textContent = codeInfo.desc;
   
       const iconName = isDay ? codeInfo.isDayIcon : codeInfo.isNightIcon;
       document.getElementById('weatherIconContainer').innerHTML = `<i data-lucide="${iconName}" class="icon-weather"></i>`;
   
       updateTheme(codeInfo.theme, isDay);
       document.getElementById('weatherBadge').textContent = isDay ? 'Daytime' : 'Nighttime';
   
       // Metrics
       const humidity = current.relative_humidity_2m;
       document.getElementById('metricHumidity').textContent = `${humidity}%`;
       document.getElementById('humidityStatus').textContent = humidity > 70 ? 'High Humidity' : humidity < 30 ? 'Dry Air' : 'Comfortable';
   
       document.getElementById('metricWind').textContent = `${Math.round(current.wind_speed_10m)} km/h`;
       document.getElementById('metricWindDir').textContent = `Direction: ${getWindDirection(current.wind_direction_10m)}`;
   
       const maxUV = daily.uv_index_max[0] || 0;
       document.getElementById('metricUV').textContent = maxUV.toFixed(1);
       document.getElementById('uvStatus').textContent = getUVDescription(maxUV);
   
       document.getElementById('metricPressure').textContent = `${Math.round(current.surface_pressure)} hPa`;
       document.getElementById('pressureStatus').textContent = current.surface_pressure > 1013 ? 'High Pressure' : 'Low Pressure';
   
       document.getElementById('metricVisibility').textContent = '10+ km';
       document.getElementById('visibilityStatus').textContent = 'Clear visibility';
   
       document.getElementById('sunriseTime').textContent = formatTimeStr(daily.sunrise[0]);
       document.getElementById('sunsetTime').textContent = formatTimeStr(daily.sunset[0]);
   
       lucide.createIcons();
   }
   
   function renderHourlyForecast() {
       const container = document.getElementById('hourlyForecastContainer');
       container.innerHTML = '';
   
       if (!currentWeatherData || !currentWeatherData.hourly) return;
   
       const hourly = currentWeatherData.hourly;
       const currentHour = new Date().getHours();
   
       for (let i = currentHour; i < currentHour + 24; i++) {
           if (!hourly.time[i]) break;
   
           const hourDate = new Date(hourly.time[i]);
           const displayTime = hourDate.toLocaleTimeString('en-US', { hour: 'numeric', hour12: true });
   
           const temp = formatTemp(hourly.temperature_2m[i]);
           const codeInfo = wmoWeatherMap[hourly.weather_code[i]] || { isDayIcon: 'cloud', isNightIcon: 'cloud' };
           const isDaytime = hourDate.getHours() >= 6 && hourDate.getHours() <= 19;
           const iconName = isDaytime ? (codeInfo.isDayIcon || 'sun') : (codeInfo.isNightIcon || 'moon');
   
           const card = document.createElement('div');
           card.className = 'hour-card glass-card-subtle';
           card.innerHTML = `
               <span class="hour-time txt-slate-200">${i === currentHour ? 'Now' : displayTime}</span>
               <div class="hour-icon-wrap txt-cyan-200">
             <i data-lucide="${iconName}" class="icon-xl"></i>
               </div>
               <span class="hour-temp">${temp}°</span>
           `;
           container.appendChild(card);
       }
   
       lucide.createIcons();
   }
   
   function renderDailyForecast() {
       const container = document.getElementById('dailyForecastContainer');
       container.innerHTML = '';
   
       if (!currentWeatherData || !currentWeatherData.daily) return;
   
       const daily = currentWeatherData.daily;
   
       daily.time.forEach((dateStr, index) => {
           const date = new Date(dateStr + 'T00:00:00');
           const dayName = index === 0 ? 'Today' : date.toLocaleDateString('en-US', { weekday: 'short' });
           const dateFormatted = date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
   
           const maxTemp = formatTemp(daily.temperature_2m_max[index]);
           const minTemp = formatTemp(daily.temperature_2m_min[index]);
           const codeInfo = wmoWeatherMap[daily.weather_code[index]] || { desc: 'Variable', isDayIcon: 'sun' };
   
           const row = document.createElement('div');
           row.className = 'day-row glass-card-subtle';
           row.style.display = 'flex';
           row.style.alignItems = 'center';
           row.style.justifyContent = 'space-between';
           row.style.padding = '12px 16px';
           row.style.borderRadius = '12px';
           row.style.marginBottom = '8px';
   
           row.innerHTML = `
               <div class="day-info" style="min-width: 80px;">
                   <p class="day-name" style="font-weight: 600;">${dayName}</p>
                   <p class="day-date txt-slate-300" style="font-size: 12px;">${dateFormatted}</p>
               </div>
               <div class="day-condition" style="display: flex; align-items: center; gap: 8px;">
                   <div class="txt-amber-300"><i data-lucide="${codeInfo.isDayIcon || 'sun'}" class="icon-lg"></i></div>
                   <span class="day-desc txt-slate-200" style="font-size: 14px;">${codeInfo.desc}</span>
               </div>
               <div class="day-temps" style="display: flex; gap: 10px; font-weight: 600;">
                   <span class="day-max txt-white">${maxTemp}°</span>
                   <span class="day-min txt-slate-300">${minTemp}°</span>
               </div>
           `;
           container.appendChild(row);
       });
   
       lucide.createIcons();
   }
   
   /* ---------------------------------------------------------------------
      FAVORITES & UNITS
      --------------------------------------------------------------------- */
   function toggleFavorite() {
       if (!activeCityData) return;
   
       const index = favorites.findIndex((f) => f.name.toLowerCase() === activeCityData.name.toLowerCase());
   
       if (index > -1) {
           favorites.splice(index, 1);
           showToast(`Removed ${activeCityData.name} from favorites.`);
       } else {
           favorites.push({ ...activeCityData });
           showToast(`Added ${activeCityData.name} to favorites!`);
       }
   
       localStorage.setItem('skypulse_favs', JSON.stringify(favorites));
       updateFavoriteButtonState();
       renderFavoritesChips();
   }
   
   function updateFavoriteButtonState() {
       if (!activeCityData) return;
   
       const isFav = favorites.some((f) => f.name.toLowerCase() === activeCityData.name.toLowerCase());
       const favIcon = document.getElementById('favIcon');
   
       favIcon.setAttribute('fill', isFav ? '#f59e0b' : 'none');
       document.getElementById('favBtn').classList.toggle('is-fav', isFav);
   }
   
   function renderFavoritesChips() {
       const container = document.getElementById('favoritesContainer');
       container.innerHTML = '';
   
       if (favorites.length === 0) {
           container.innerHTML = `<span class="favorites-empty" style="font-size: 12px; color: rgba(203,213,225,0.6);">No saved cities. Search and click the star to save locations!</span>`;
           return;
       }
   
       favorites.forEach((fav) => {
           const chip = document.createElement('button');
           chip.className = 'fav-chip glass-card-subtle';
           chip.innerHTML = `
               <i data-lucide="map-pin" class="icon-xs txt-cyan-300"></i>
               <span>${fav.name}</span>
           `;
           chip.onclick = () => fetchWeatherByCoords(fav.lat, fav.lon, fav.name, fav.country);
           container.appendChild(chip);
       });
   
       lucide.createIcons();
   }
   
   function setUnit(unit) {
       if (currentUnit === unit) return;
       currentUnit = unit;
   
       document.getElementById('unitC').classList.toggle('is-active', unit === 'C');
       document.getElementById('unitF').classList.toggle('is-active', unit === 'F');
   
       renderCurrentWeather();
       renderHourlyForecast();
       renderDailyForecast();
   }
   
   /* ---------------------------------------------------------------------
      HELPERS & TOASTS
      --------------------------------------------------------------------- */
   function formatTemp(celsius) {
       if (celsius === undefined || celsius === null) return '--';
       if (currentUnit === 'F') {
           return Math.round((celsius * 9 / 5) + 32);
       }
       return Math.round(celsius);
   }
   
   function updateTheme(themeCategory, isDay) {
       let themeClass;
       switch (themeCategory) {
           case 'clear':
               themeClass = isDay ? 'theme-clear-day' : 'theme-clear-night';
               break;
           case 'clouds':
               themeClass = isDay ? 'theme-clouds-day' : 'theme-clouds-night';
               break;
           case 'rain':
               themeClass = 'theme-rain';
               break;
           case 'snow':
               themeClass = 'theme-snow';
               break;
           case 'thunderstorm':
               themeClass = 'theme-thunderstorm';
               break;
           default:
               themeClass = 'theme-default';
       }
   
       const body = document.body;
       body.classList.remove(...THEME_CLASSES);
       body.classList.add(themeClass);
   }
   
   function getWindDirection(deg) {
       const directions = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
       return directions[Math.round(deg / 45) % 8];
   }
   
   function getUVDescription(uv) {
       if (uv <= 2) return 'Low (Safe)';
       if (uv <= 5) return 'Moderate (Wear Sunscreen)';
       if (uv <= 7) return 'High (Seek Shade)';
       if (uv <= 10) return 'Very High (Protect Skin)';
       return 'Extreme Caution';
   }
   
   function formatTimeStr(isoStr) {
       if (!isoStr) return '--';
       const date = new Date(isoStr);
       return date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
   }
   
   function showToast(message) {
       const toast = document.getElementById('toast');
       const toastMsg = document.getElementById('toastMsg');
   
       toastMsg.textContent = message;
       toast.classList.remove('hidden');
       toast.style.display = 'flex';
       toast.style.alignItems = 'center';
       toast.style.gap = '10px';
       toast.style.position = 'fixed';
       toast.style.bottom = '20px';
       toast.style.right = '20px';
       toast.style.zIndex = '1000';
       toast.style.padding = '12px 20px';
       toast.style.borderRadius = '12px';
   
       setTimeout(() => {
           toast.classList.add('hidden');
       }, 3000);
   }