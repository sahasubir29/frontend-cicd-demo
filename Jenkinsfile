
pipeline {
    agent any

    environment {
        DOCKER_IMAGE = "sahasubir29/demo-frontend"
        IMAGE_TAG = "${BUILD_NUMBER}"
        CONTAINER_NAME = "react-frontend"
        NETWORK_NAME = "app-network"
        DOCKER_CREDENTIALS_ID = "docker-hub-creds"
    }

    stages {
        stage('Check Docker') {
            steps {
                bat '''
                    echo Checking Docker CLI...
                    where.exe docker

                    echo Checking Docker version...
                    docker --version

                    echo Checking Docker engine...
                    docker info
                '''
            }
        }
        stage('Checkout') {
            steps {
                checkout scm
            }
        }

        stage('Install Dependencies') {
            steps {
                bat 'npm ci'
            }
        }

        stage('Lint (ESLint)') {
            steps {
                script {
                    int lintStatus = bat(
                        script: 'npm run lint',
                        returnStatus: true
                    )

                    if (lintStatus != 0) {
                        echo "WARNING: ESLint found issues. Continuing for POC only."
                    } else {
                        echo "ESLint passed successfully."
                    }
                }
            }
        }

        stage('Build & Push Image') {
            when {
                branch 'master'
            }
            steps {
                bat """
                    docker build -t ${DOCKER_IMAGE}:${IMAGE_TAG} .
                    docker tag ${DOCKER_IMAGE}:${IMAGE_TAG} ${DOCKER_IMAGE}:latest
                """

                withCredentials([usernamePassword(
                    credentialsId: env.DOCKER_CREDENTIALS_ID,
                    usernameVariable: 'DOCKER_USER',
                    passwordVariable: 'DOCKER_PASS'
                )]) {
                    powershell '''
                        Write-Host "Username OK: $($env:DOCKER_USER -ceq 'sahasubir29')"
                        Write-Host "Is a token: $($env:DOCKER_PASS.StartsWith('dckr_pat_'))"
                        Write-Host "Extra spaces: $($env:DOCKER_PASS -cne $env:DOCKER_PASS.Trim())"
                    '''
                    bat '@echo %DOCKER_PASS%| docker login -u %DOCKER_USER% --password-stdin'
                    bat "docker push ${DOCKER_IMAGE}:${IMAGE_TAG}"
                    bat "docker push ${DOCKER_IMAGE}:latest"
                    bat 'docker logout'
                }
            }
        }

        stage('Deploy Frontend') {
            when {
                branch 'master'
            }
            steps {
                bat """
                    docker network inspect ${NETWORK_NAME} >nul 2>&1
                    if errorlevel 1 docker network create ${NETWORK_NAME}

                    docker stop ${CONTAINER_NAME} 2>nul
                    docker rm ${CONTAINER_NAME} 2>nul

                    docker run -d ^
                      --name ${CONTAINER_NAME} ^
                      --network ${NETWORK_NAME} ^
                      -p 8085:80 ^
                      --restart always ^
                      ${DOCKER_IMAGE}:${IMAGE_TAG}

                    if errorlevel 1 exit /b 1
                """
            }
        }

        stage('Health Check') {
            when {
                branch 'master'
            }
            steps {
                bat '''
                    powershell -NoProfile -Command "$url='http://localhost:8085'; $ok=$false; for ($i=1; $i -le 12; $i++) { try { $r=Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 5; if ($r.StatusCode -eq 200) { $ok=$true; break } } catch { Start-Sleep -Seconds 5 } }; if (-not $ok) { Write-Error 'Frontend health check failed'; exit 1 }"
                '''
            }
        }
    }

    post {
        always {
            cleanWs()
        }
    }
}
