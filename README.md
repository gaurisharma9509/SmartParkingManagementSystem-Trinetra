# Smart Parking Management System

# Developed by Team TRINETRA

A smart parking management system that uses **Arduino, ultrasonic sensors, Node.js, FastAPI, and a web-based dashboard** to monitor parking-slot occupancy and display real-time parking status.

# Project Overview

The **Smart Parking Management System** is designed to simplify parking management by automatically detecting whether parking spaces are **VACANT** or **OCCUPIED**.

The system integrates hardware sensors with a web application so that parking-slot information can be monitored through a centralized dashboard.

# System Flow

**Ultrasonic Sensor → Arduino → Node.js Bridge → FastAPI Backend → Web Dashboard**

---

# Features

* 🅿️ Real-time parking-slot monitoring
* 🟢 VACANT / 🔴 OCCUPIED status
* 📊 Interactive parking dashboard
* 🔌 Arduino hardware integration
* 📡 Serial communication
* ⚙️ FastAPI backend
* 🌐 HTML, CSS and JavaScript frontend
* 🔗 Node.js communication layer
* 🔐 Login interface
* 📄 Parking report interface

# Technologies Used

# Frontend

* HTML5
* CSS3
* JavaScript

# Backend

* Python
* FastAPI
* Uvicorn

# Hardware

* Arduino
* Ultrasonic sensors
* Serial communication

# Node.js

* Node.js
* Express
* SerialPort
* SerialPort Readline Parser

# Parking Configuration

The current dashboard is configured with:

* **3 parking zones**
* **8 slots per zone**
* **24 total parking slots**

Each parking slot displays its current status as either **VACANT** or **OCCUPIED**.

## 📂 Project Structure

```text
Smart-Parking-Management-System/
│
├── index.html
├── login.html
├── report.html
│
├── script.js
├── style.css
│
├── backend.py
├── server.js
├── bridge.js
├── FILES.cpp
│
├── package.json
├── package-lock.json
│
├── api_docs.md
│
├── StartBridge.bat
├── StartNodeServer.bat
│
└── imgtri.png
```

# How It Works

1. The ultrasonic sensor measures the distance within a parking slot.
2. Arduino processes the sensor readings.
3. The parking information is transmitted through serial communication.
4. The Node.js layer handles communication with the hardware.
5. The FastAPI backend provides the parking-status service.
6. The frontend dashboard displays the parking information.
7. Each slot is represented as **VACANT** or **OCCUPIED** based on the received status.

# Objectives

* Automate parking-slot occupancy detection
* Reduce the time required to find available parking
* Provide centralized parking information
* Integrate IoT hardware with a web application
* Improve parking management through real-time monitoring

# Team

**Team TRINETRA**

# Project

**Smart Parking Management System**

# Future Scope

* Mobile application integration
* Cloud-based parking monitoring
* Parking availability notifications
* Parking analytics and statistics
* Online parking reservation
* Automated parking reports
* Expansion to larger parking facilities

# Documentation

API-related information is available in:

`api_docs.md`

# Project Status

The project integrates the **frontend dashboard, backend services, Node.js communication layer, and Arduino-based parking detection system**.

Hardware integration and real-time sensor testing are part of the final system setup.
