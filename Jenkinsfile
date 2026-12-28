pipeline {
    agent any

    environment {
        DOCKER_IMAGE = "subir/demo-frontend"
        IMAGE_TAG = "${env.BUILD_NUMBER}"
    }

    stages {
        stage('Checkout') {
            steps { checkout scm }
        }

        stage('Lint (ESLint)') {
            steps {
                bat 'npm ci'
                bat 'npm run lint'
            }
        }

        stage('Build & Push Image') {
            when { branch 'master' }
            steps {
                bat "docker build -t ${DOCKER_IMAGE}:${IMAGE_TAG} -t ${DOCKER_IMAGE}:latest ."
                withCredentials([usernamePassword(credentialsId: 'docker-hub-creds', usernameVariable: 'USER', passwordVariable: 'PASS')]) {
                    bat 'echo %PASS% | docker login -u %USER% --password-stdin'
                    bat "docker push ${DOCKER_IMAGE}:${IMAGE_TAG}"
                    bat "docker push ${DOCKER_IMAGE}:latest"
                }
            }
        }

        stage('Deploy Frontend') {
            when { branch 'master' }
            steps {
                // Local deployment on Docker Desktop (for remote Linux server, wrap in sshagent)
                bat """
                    docker network create app-network || exit 0
                    docker stop react-frontend || exit 0
                    docker rm react-frontend || exit 0
                    docker run -d --name react-frontend --network app-network -p 8085:80 --restart always ${DOCKER_IMAGE}:latest
                """
            }
        }
    }

    post {
        always { cleanWs() }
    }
}
