const http = require('http');

const BASE_URL = 'http://localhost:3000';

// Test utility function
async function makeRequest(method, path, data = null) {
    return new Promise((resolve, reject) => {
        const options = {
            hostname: 'localhost',
            port: 3001,
            path: path,
            method: method,
            headers: {
                'Content-Type': 'application/json',
                'User-Agent': 'URL-Shortener-Test/1.0'
            }
        };

        const req = http.request(options, (res) => {
            let responseData = '';
            
            res.on('data', (chunk) => {
                responseData += chunk;
            });
            
            res.on('end', () => {
                try {
                    const parsedData = responseData ? JSON.parse(responseData) : {};
                    resolve({
                        status: res.statusCode,
                        headers: res.headers,
                        data: parsedData
                    });
                } catch (e) {
                    resolve({
                        status: res.statusCode,
                        headers: res.headers,
                        data: responseData
                    });
                }
            });
        });

        req.on('error', (error) => {
            reject(error);
        });

        if (data) {
            req.write(JSON.stringify(data));
        }
        
        req.end();
    });
}

// Test functions
async function testHealthCheck() {
    console.log('\n=== Testing Health Check ===');
    try {
        const response = await makeRequest('GET', '/');
        console.log(`Status: ${response.status}`);
        console.log('Response:', JSON.stringify(response.data, null, 2));
        return response.status === 200;
    } catch (error) {
        console.error('Health check failed:', error.message);
        return false;
    }
}

async function testCreateShortUrl() {
    console.log('\n=== Testing Create Short URL ===');
    
    const testData = {
        url: "https://very-very-very-long-and-descriptive-subdomain-that-goes-on-and-on.somedomain.com/additional/directory/levels/for/more/length/really-log-sub-domain/a-really-log-page",
        validity: 30,
        shortcode: "test1"
    };
    
    try {
        const response = await makeRequest('POST', '/shorturls', testData);
        console.log(`Status: ${response.status}`);
        console.log('Response:', JSON.stringify(response.data, null, 2));
        
        if (response.status === 201) {
            return response.data.shortlink;
        }
        return null;
    } catch (error) {
        console.error('Create short URL failed:', error.message);
        return null;
    }
}

async function testCreateWithoutCustomShortcode() {
    console.log('\n=== Testing Create Without Custom Shortcode ===');
    
    const testData = {
        url: "https://www.google.com",
        validity: 60
    };
    
    try {
        const response = await makeRequest('POST', '/shorturls', testData);
        console.log(`Status: ${response.status}`);
        console.log('Response:', JSON.stringify(response.data, null, 2));
        
        if (response.status === 201) {
            return response.data.shortlink;
        }
        return null;
    } catch (error) {
        console.error('Create without shortcode failed:', error.message);
        return null;
    }
}

async function testRedirection(shortlink) {
    console.log('\n=== Testing Redirection ===');
    
    if (!shortlink) {
        console.log('No shortlink to test');
        return false;
    }
    
    const shortcode = shortlink.split('/').pop();
    
    try {
        const response = await makeRequest('GET', `/${shortcode}`);
        console.log(`Status: ${response.status}`);
        console.log('Location Header:', response.headers.location || 'Not set');
        
        // For redirects, we expect status 302 and location header
        return response.status === 302 && response.headers.location;
    } catch (error) {
        console.error('Redirection test failed:', error.message);
        return false;
    }
}

async function testInvalidUrl() {
    console.log('\n=== Testing Invalid URL ===');
    
    const testData = {
        url: "not-a-valid-url",
        validity: 30
    };
    
    try {
        const response = await makeRequest('POST', '/shorturls', testData);
        console.log(`Status: ${response.status}`);
        console.log('Response:', JSON.stringify(response.data, null, 2));
        return response.status === 400;
    } catch (error) {
        console.error('Invalid URL test failed:', error.message);
        return false;
    }
}

async function testDuplicateShortcode() {
    console.log('\n=== Testing Duplicate Shortcode ===');
    
    const testData = {
        url: "https://www.example.com",
        validity: 30,
        shortcode: "test1" // This should already exist from first test
    };
    
    try {
        const response = await makeRequest('POST', '/shorturls', testData);
        console.log(`Status: ${response.status}`);
        console.log('Response:', JSON.stringify(response.data, null, 2));
        return response.status === 409;
    } catch (error) {
        console.error('Duplicate shortcode test failed:', error.message);
        return false;
    }
}

async function testNonExistentShortcode() {
    console.log('\n=== Testing Non-existent Shortcode ===');
    
    try {
        const response = await makeRequest('GET', '/nonexistent');
        console.log(`Status: ${response.status}`);
        console.log('Response:', JSON.stringify(response.data, null, 2));
        return response.status === 404;
    } catch (error) {
        console.error('Non-existent shortcode test failed:', error.message);
        return false;
    }
}

async function testStats(shortlink) {
    console.log('\n=== Testing Statistics ===');
    
    if (!shortlink) {
        console.log('No shortlink to test stats for');
        return false;
    }
    
    const shortcode = shortlink.split('/').pop();
    
    try {
        const response = await makeRequest('GET', `/stats/${shortcode}`);
        console.log(`Status: ${response.status}`);
        console.log('Response:', JSON.stringify(response.data, null, 2));
        return response.status === 200;
    } catch (error) {
        console.error('Stats test failed:', error.message);
        return false;
    }
}

// Main test runner
async function runTests() {
    console.log('🚀 Starting URL Shortener API Tests');
    console.log('=====================================');
    
    const results = [];
    
    // Wait for server to be ready
    console.log('Waiting 2 seconds for server to be ready...');
    await new Promise(resolve => setTimeout(resolve, 2000));
    
    // Run all tests
    results.push({ name: 'Health Check', passed: await testHealthCheck() });
    
    const shortlink1 = await testCreateShortUrl();
    results.push({ name: 'Create Short URL', passed: !!shortlink1 });
    
    const shortlink2 = await testCreateWithoutCustomShortcode();
    results.push({ name: 'Create Without Custom Shortcode', passed: !!shortlink2 });
    
    results.push({ name: 'Redirection', passed: await testRedirection(shortlink1) });
    results.push({ name: 'Invalid URL', passed: await testInvalidUrl() });
    results.push({ name: 'Duplicate Shortcode', passed: await testDuplicateShortcode() });
    results.push({ name: 'Non-existent Shortcode', passed: await testNonExistentShortcode() });
    results.push({ name: 'Statistics', passed: await testStats(shortlink1) });
    
    // Print summary
    console.log('\n🏁 Test Results Summary');
    console.log('========================');
    
    const passed = results.filter(r => r.passed).length;
    const total = results.length;
    
    results.forEach(result => {
        console.log(`${result.passed ? '✅' : '❌'} ${result.name}`);
    });
    
    console.log(`\nOverall: ${passed}/${total} tests passed`);
    
    if (passed === total) {
        console.log('🎉 All tests passed! Your API is working correctly.');
    } else {
        console.log('⚠️  Some tests failed. Check the output above for details.');
    }
}

// Run the tests
if (require.main === module) {
    runTests().catch(console.error);
}

module.exports = { runTests };