const crypto = require('crypto');
const axios = require('axios');

// Configuration for Kraken API
const API_KEY = '2J/amVE61y0K0k34qVduE2fSiQTMpppw6Y+K+b+qt9zk7o+UvtBQTwBq';
const API_SECRET = '6CEQlIa0+YrlxBXWAfdvkpcCpVK3UT5Yidpg/o/36f60WWETLU1bU1jJwHK14LqFJq1T3FRj1Pdj/kk8zuhRiUJi';
const BASE_URL = 'https://futures.kraken.com';
const DEEPSEEK_API_KEY = 'sk-ae85860567f8462b95e774393dfb5dc3'; // Replace with actual key
const DEEPSEEK_CHAT_API = 'https://api.deepseek.com/v1/chat/completions'; // Verify correct endpoint

// Configurable loop settings
const LOOP_DELAY_MS = 60000; // 1 minute between iterations (adjust as needed)
const MAX_ITERATIONS = 100;   // Safety limit to prevent infinite loops (set to null for unlimited)

const executionHistory = [];

// Generate nonce
let nonceCounter = 0;
function createNonce() {
  const timestamp = Date.now();
  return timestamp + ('0000' + nonceCounter++).slice(-5);
}

// Sign request
function signRequest(endpoint, nonce, postData = '') {
  const path = endpoint.startsWith('/derivatives') 
    ? endpoint.slice('/derivatives'.length)
    : endpoint;
  const message = postData + nonce + path;
  const hash = crypto.createHash('sha256').update(message).digest();
  const secretDecoded = Buffer.from(API_SECRET, 'base64');
  const hmac = crypto.createHmac('sha512', secretDecoded);
  return hmac.update(hash).digest('base64');
}

// Fetch BTC price data
async function fetchKrakenDailyBTCData(pair = 'XBTUSD', days = 30) {
  try {
    const since = Math.floor((Date.now() - (days * 24 * 60 * 60 * 1000)) / 1000);
    const response = await axios.get(
      `https://api.kraken.com/0/public/OHLC?pair=${pair}&interval=1440&since=${since}`
    );
    const data = response.data;
    
    if (data.error && data.error.length > 0) {
      console.error('Kraken API error:', data.error);
      return null;
    }
    
    const resultKey = Object.keys(data.result)[0];
    const ohlcData = data.result[resultKey];
    
    return ohlcData.map(item => {
      const [time, open, high, low, close, vwap, volume, count] = item.map(Number);
      return {
        date: new Date(time * 1000).toISOString().split('T')[0],
        timestamp: time,
        open,
        high,
        low,
        close,
        vwap,
        volume,
        count
      };
    });
  } catch (error) {
    console.error('Error fetching Kraken OHLC data:', error.message);
    return null;
  }
}
async function fetchKrakenHourlyBTCData(pair = 'XBTUSD', days = 4) {
  try {
    // Calculate the since parameter (Unix timestamp for days ago)
    const since = Math.floor((Date.now() - (days * 24 * 60 * 60 * 1000)) / 1000);
    
    // Using interval=60 for hourly data (60 minutes)
    const response = await fetch(
      `https://api.kraken.com/0/public/OHLC?pair=${pair}&interval=60&since=${since}`
    );
    const data = await response.json();
    
    if (data.error && data.error.length > 0) {
      console.error('Kraken API error:', data.error);
      return null;
    }
    
    // The pair name in response might be different (e.g., XXBTZUSD)
    const resultKey = Object.keys(data.result)[0];
    const ohlcData = data.result[resultKey];
    
    // Format the data into a more readable structure
    return ohlcData.map(item => {
      const [time, open, high, low, close, vwap, volume, count] = item.map(Number);
      return {
        date: new Date(time * 1000).toISOString(),
        timestamp: time,
        open,
        high,
        low,
        close,
        vwap,
        volume,
        count
      };
    });
  } catch (error) {
    console.error('Error fetching Kraken OHLC data:', error);
    return null;
  }
}
// Fetch open positions
async function getOpenPositions() {
  const endpoint = '/derivatives/api/v3/openpositions';
  const nonce = createNonce();
  const authent = signRequest(endpoint, nonce);

  const headers = {
    'APIKey': API_KEY,
    'Nonce': nonce,
    'Authent': authent,
    'Content-Type': 'application/json'
  };

  try {
    const response = await axios.get(BASE_URL + endpoint, { headers });
    return response.data;
  } catch (error) {
    console.error('Error fetching positions:', error.response?.data || error.message);
    throw error;
  }
}

// Fetch account funds
async function getFuturesFunds() {
  const endpoint = '/derivatives/api/v3/accounts';
  const nonce = createNonce();
  const authent = signRequest(endpoint, nonce);

  const headers = {
    'APIKey': API_KEY,
    'Nonce': nonce,
    'Authent': authent,
    'Content-Type': 'application/json'
  };

  try {
    const response = await axios.get(BASE_URL + endpoint, { headers });
    return response.data;
  } catch (error) {
    console.error('Error fetching funds:', error.response?.data || error.message);
    throw error;
  }
}
async function getAvailableMarginUSD() {
  const endpoint = '/derivatives/api/v3/accounts';
  const nonce = createNonce();
  const authent = signRequest(endpoint, nonce);

  const headers = {
    'APIKey': API_KEY,
    'Nonce': nonce,
    'Authent': authent,
    'Content-Type': 'application/json'
  };
  try {
    const response = await axios.get(BASE_URL + endpoint, { headers });
    // Extract the available margin in USD from the flex account
    console.log(response.data.accounts.flex.availableMargin);
    return response.data.accounts.flex.availableMargin;
  } catch (error) {
    console.error('Error fetching available margin:', error.response?.data || error.message);
    throw error;
  }
}
async function getAvailableMarginAndBTC() {
  // First get the available USD margin
  const endpoint = '/derivatives/api/v3/accounts';
  const nonce = createNonce();
  const authent = signRequest(endpoint, nonce);

  const headers = {
    'APIKey': API_KEY,
    'Nonce': nonce,
    'Authent': authent,
    'Content-Type': 'application/json'
  };

  try {
    // 1. Get available margin in USD
    const marginResponse = await axios.get(BASE_URL + endpoint, { headers });
    const availableMarginUSD = marginResponse.data.accounts.flex.availableMargin;
    
    // 2. Get current BTC price in USD from Kraken
    const btcPriceResponse = await axios.get('https://api.kraken.com/0/public/Ticker?pair=XBTUSD');
    const btcPrice = parseFloat(btcPriceResponse.data.result.XXBTZUSD.a[0]); // Ask price
    
    // 3. Calculate equivalent BTC amount
    const availableMarginBTC = availableMarginUSD / btcPrice;
    
    // Return both values
    return {
      usd: availableMarginUSD,
      btc: availableMarginBTC,
      btcPrice: btcPrice // Optional: include the BTC price used for conversion
    };
    
  } catch (error) {
    console.error('Error:', error.response?.data || error.message);
    throw error;
  }
}


async function sendOrder(orderType, symbol, side, size, limitPrice = '', stopPrice = null, clientOrderId = null) {
  const endpoint = '/derivatives/api/v3/sendorder';
  const nonce = createNonce();
  
  // Build the form-urlencoded data string
  let data = `orderType=${orderType}&symbol=${symbol}&side=${side}&size=${size}`;
  if (limitPrice) data += `&limitPrice=${limitPrice}`;
  if (stopPrice) data += `&stopPrice=${stopPrice}`;
  if (clientOrderId) data += `&cliOrdId=${clientOrderId}`;
  
  const authent = signRequest(endpoint, nonce, data);
  
  const headers = {
    'Accept': 'application/json',
    'APIKey': API_KEY,
    'Nonce': nonce,
    'Authent': authent,
    'Content-Type': 'application/x-www-form-urlencoded',
    'Content-Length': data.length.toString()
  };
  
  try {
    const response = await axios.post(BASE_URL + endpoint, data, { headers });
    console.log('Order placed successfully:', response.data);
    return response.data;
  } catch (error) {
    console.error('Error placing order:', error.response ? error.response.data : error.message);
    throw error;
  }
}
async function sendToDeepSeek(btcDailyData, btcHourlyData, positions, funds, executionHistory = []) {
  try {
    // Format execution history for the prompt
    const formattedHistory = executionHistory.map(entry => 
      `[${entry.timestamp}] ${entry.message}`
    ).join('\n');

    // Prepare the prompt with all the data
    const prompt = {
  role: "user",
  content: `You are an advanced trading AI with two capabilities:
            1. REASONING: Perform complex market analysis and strategic planning
            2. EXECUTION: Output precise commands to implement your strategy

            Your ONLY output format must be:
            === ANALYSIS ===
            [Your detailed market analysis, risk assessment, and profit potential]
            [Explanation of why the chosen action maximizes profit]
            [Consideration of historical patterns from execution history]

            === COMMANDS ===
            [EXACTLY ONE of these executable commands per response]
            send_order(buy/sell, amount_in_BTC)  // Open/close positions
            OR
            wait(minutes)                         // Pause before next action

            RULES:
            - You can send an order up to 10 times bigger than your funds allow because you are trading 10x BTC future contracts
            - Always consider: volatility, trends, and execution history
            - Prioritize high-probability profit opportunities over frequent trading
            - A trade costs around 5 cents 

            ======= EXECUTION HISTORY =======
            ${formattedHistory}

            ======= CURRENT MARKET DATA =======
            BTC Price Data (last 30 days): ${JSON.stringify(btcDailyData)}
            BTC Price Data (last 4 Days): ${JSON.stringify(btcHourlyData)}

            ======= CURRENT POSITIONS =======
            ${JSON.stringify(positions.openPositions || [])}

            ======= ACCOUNT BALANCES =======
            //${JSON.stringify(funds.accounts || {})}
            Available Margin:$${funds.usd.toFixed(2)} USD
            Equivalent BTC: ${funds.btc.toFixed(8)} BTC
            Current BTC Price: $${funds.btcPrice.toFixed(2)} USD/BTC
            Your response MUST contain both sections:
            1. Detailed reasoning proving your command will generate profit
            2. ONE executable command in exact specified format`
};
console.log(prompt);
    // Send to DeepSeek Chat API
    const response = await axios.post(DEEPSEEK_CHAT_API, {
      model: "deepseek-chat",
      messages: [prompt],
      temperature: 0.3,
      max_tokens: 1000
    }, {
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${DEEPSEEK_API_KEY}`
      }
    });

    const analysis = response.data.choices[0]?.message?.content;
    
    // Add this analysis request to history
  //  addToHistory(`Sent analysis request to DeepSeek. Response: ${analysis.substring(0, 100)}...`);
    
    return analysis;
  } catch (error) {
    const errorMsg = `Error sending data to DeepSeek: ${error.response?.data || error.message}`;
    console.error(errorMsg);
    throw error;
  }
  }
// Send data to DeepSeek for analysis
 async function parseAndExecuteBotResponse(response) {
    const commands = [];
    const commandRegex = /(wait\((\d+)\)|send_order\s*\(\s*(buy|sell)\s*,\s*([\d.]+)\s*\))/gi;
    let match;
    
    // Process all commands in the order they appear
    while ((match = commandRegex.exec(response)) !== null) {
        if (match[0].startsWith('wait')) {
            // Process wait command
            const minutes = parseInt(match[2]);
            console.log(`[SYSTEM] Initiating wait period: ${minutes} minute(s)`);
            await new Promise(resolve => setTimeout(resolve, minutes * 60000));
            console.log(`[SYSTEM] Wait period completed`);
            commands.push({ type: 'wait', minutes });
        } 
        else if (match[0].startsWith('send_order')) {
            // Process order command
            const side = match[3].toLowerCase();
            const originalSize = parseFloat(match[4]);
            // Truncate to 4 decimal places
            const truncatedSize = Math.floor(originalSize * 10000) / 10000;
            
            console.log(`[TRADE] Preparing ${side} order: Requested ${originalSize} BTC | Rounded to ${truncatedSize} BTC`);
            try {
                const result = await sendOrder(
                    'mkt',
                    'PF_XBTUSD',
                    side,
                    truncatedSize,
                    ''
                );
                console.log(`[TRADE] Order executed successfully | ${side.toUpperCase()} ${truncatedSize} BTC`);
                commands.push({ type: 'order', side, originalSize, truncatedSize, result });
            } catch (error) {
                console.error(`[ERROR] Order execution failed: ${error.message}`);
                commands.push({ type: 'order', side, originalSize, truncatedSize, error: error.message });
            }
        }
    }
    
    return commands.length > 0 ? commands : null;
}
// Add a delay function for the loop
function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}


// 
// Initialize execution history


function addToHistory(msg) {
  const entry = {
    timestamp: new Date().toISOString(),
    message: msg
  };
  executionHistory.push(entry);
  return entry;
}

async function main() {
  try {
    console.log('Fetching Kraken data and analyzing with DeepSeek...');
    
    // Fetch all data in parallel
    const [btcData, btcDailyData, btcHourlyData, positions, funds] = await Promise.all([
      fetchKrakenDailyBTCData(),
      fetchKrakenDailyBTCData(),
  fetchKrakenHourlyBTCData(),  //
      getOpenPositions(),
      getAvailableMarginAndBTC()//  getFuturesFunds()
    ]);
    
    // Send data to DeepSeek for analysis
    const analysis = await sendToDeepSeek(btcDailyData, btcHourlyData, positions, funds);
    
    const analysisMsg = '\nDeepSeek:\n' + analysis;
    //addToHistory(analysisMsg);
    console.log(analysisMsg);

    // Execute the recommended actions
    const executionResults = await parseAndExecuteBotResponse(analysis);
    const resultsMsg = '\nExecution Results:' + JSON.stringify(executionResults, null, 2);
    addToHistory(resultsMsg);
    console.log(resultsMsg);
    
  } catch (error) {
    const errorMsg = 'Error in main execution: ' + error.message;
    //addToHistory(errorMsg);
    console.error(errorMsg);
  } finally {
    // Always schedule the next iteration
    return delay(LOOP_DELAY_MS);
  }
}

// Start the continuous loop
(async function runLoop() {
  let iteration = 0;
  
  while (MAX_ITERATIONS === null || iteration < MAX_ITERATIONS) {
    iteration++;
    console.log(`\nStarting iteration ${iteration}...`);
    
    await main();
    
    console.log(`Completed iteration ${iteration}`);
  }
  
  const finalMsg = 'Loop completed - reached maximum iterations';
  console.log(finalMsg);
  
  // Optionally: Do something with the executionHistory
  // For example, save to file or send to monitoring system
  console.log('\nFull Execution History:');
  console.log(executionHistory);
})();
